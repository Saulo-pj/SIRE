import {randomUUID} from 'node:crypto';
import {createHceSecurity} from './hce-security.js';

export function registerAccountAPI({app, core, auth, allow, route, demoAccess, hcePaymentsEnabled=false, onMobileActivity}) {
  const hce=createHceSecurity({core,paymentEnabled:hcePaymentsEnabled});
  const fail = (message, status=400) => { throw Object.assign(new Error(message), {status}); };
  const me = user => {
    const id = user.passengerId || core.db.prepare('SELECT id FROM passengers WHERE card_id=?').get(user.cardId)?.id;
    if (!id) fail('La cuenta de acceso no está vinculada a un pasajero.', 409);
    return id;
  };
  const actor = user => user.email;
  const atomicIdentity = operation => {
    const before = auth.snapshot();
    try { return core.accounts.transaction(operation); }
    catch (error) { auth.restore(before); throw error; }
  };
  app.get('/api/client-config', (req,res) => res.json({version:3, demoAccess, authenticationRequired:!demoAccess, currency:'PEN', moneyUnit:'cent', hcePaymentEnabled:hcePaymentsEnabled, hcePaymentVerified:false}));
  app.post('/api/auth/register', route((req,res) => {
    const {name,email,password,phone,document,requestedProfile='regular'}=req.body;
    if (typeof password!=='string'||password.length<10||password.length>200) fail('La contraseña debe tener entre 10 y 200 caracteres.');
    const user = atomicIdentity(() => {
      const identity = auth.register({name,email,password,role:'passenger'}).user;
      const account = core.accounts.create({name:identity.name,email:identity.email,phone,document,requestedProfile});
      return auth.linkPassenger(identity.email,{passengerId:account.id});
    });
    core.notify();res.status(201).json({user,benefitStatus:requestedProfile==='regular'?'regular':'pending-review'});
  }));
  app.get('/api/auth/me', allow('passenger','driver','atu','empresa','inspector'), (req,res) => res.json({user:auth.getUser(req.user.email)}));
  app.get('/api/me/dashboard', allow('passenger'), (req,res) => {
    onMobileActivity?.();
    const id=me(req.user), s=core.state();
    res.json({account:core.accounts.view(id), history:core.history(id),
      state:{selected:s.selected, quote:s.selected?core.accounts.quote(id,s.selected.amountCents,{routeId:s.selected.routeId}):null, tracking:s.tracking, journey:s.journey?{plate:s.journey.plate,direction:s.journey.direction,status:s.journey.status}:null,demoMode:s.demoMode,farePolicy:core.accounts.fares()},
      reconciliation:core.accounts.reconciliation(id), syncedAt:new Date().toISOString()});
  });
  app.post('/api/me/pay', allow('passenger'), route((req,res) => res.json(core.pay({requestId:req.body.requestId,selectionId:req.body.selectionId,passengerId:me(req.user),method:'APP_ACCOUNT',actor:actor(req.user)}))));
  app.post('/api/me/recharges', allow('passenger'), route((req,res) => res.json(core.recharge({requestId:req.body.requestId,amountCents:req.body.amountCents,paymentMethod:req.body.paymentMethod,passengerId:me(req.user),actor:actor(req.user)}))));
  app.post('/api/me/cards/claim', allow('passenger'), route((req,res) => {const account=core.accounts.claimEnrollment(me(req.user),req.body.code,req.body.expectedUid);core.notify();res.json(account);}));
  app.post('/api/me/virtual-credentials', allow('passenger'), route((req,res) => {const account=core.accounts.linkVirtual(me(req.user),req.body.credentialId);core.notify();res.json(account);}));
  app.post('/api/me/hce-key',allow('passenger'),route((req,res)=>res.json(hce.register(me(req.user),req.body.credentialId,req.body.publicKey))));
  app.post('/api/pos/hce/challenges',allow('driver','atu'),route((req,res)=>res.status(201).json(hce.challenge(actor(req.user),req.body.credentialId))));
  app.post('/api/pos/hce/verify',allow('driver','atu'),route((req,res)=>res.json(hce.confirm(actor(req.user),req.body.challengeId,req.body.signature))));
  app.patch('/api/me/credentials', allow('passenger'), route((req,res) => {const account=core.accounts.setCredentialStatus(me(req.user),req.body.type,req.body.identifier,req.body.status);core.notify();res.json(account);}));
  app.delete('/api/me/credentials', allow('passenger'), route((req,res) => {const account=core.accounts.unlinkCredential(me(req.user),req.body.type,req.body.identifier);core.notify();res.json(account);}));
  app.post('/api/pos/card-enrollments', allow('driver','atu'), route((req,res) => res.status(201).json(core.accounts.createEnrollment(req.body.uid,actor(req.user)))));
  app.post('/api/pos/resolve', allow('driver','atu'), route((req,res) => {
    const account=core.accounts.resolveCredential(req.body.type,req.body.identifier);
    const fare=core.state().selected;
    res.json({account,quote:fare?core.accounts.quote(account.id,fare.amountCents,{routeId:fare.routeId}):null,requiresExplicitAuthorization:true,credentialSecurity:'LAB_IDENTIFIER_ONLY'});
  }));
  app.post('/api/pos/pay', allow('driver','atu'), route((req,res) => {
    const account=core.accounts.resolveCredential(req.body.type,req.body.identifier);
    if (req.body.authorize!==true) fail('La operación requiere autorización explícita.');
    if(req.body.type==='virtual'&&!demoAccess) fail('Pago HCE bloqueado: autenticación y recepción RF pendientes de verificación.',409);
    res.json(core.pay({requestId:req.body.requestId,selectionId:req.body.selectionId,passengerId:account.id,actor:actor(req.user),method:req.body.type==='physical'?'MIFARE_UID_LAB':'HCE_IDENTIFIER_DEMO'}));
  }));
  app.get('/api/fare-policy', allow('atu','driver','passenger','empresa','inspector'), (req,res)=>res.json(core.accounts.fares()));
  app.patch('/api/fare-policy', allow('atu'), route((req,res)=>{const policy=core.accounts.configureFares(req.body,actor(req.user));core.notify();res.json(policy);}));
  app.post('/api/pos/distance-fare', allow('driver','atu'), route((req,res)=>{
    const count=req.body.stopCount;
    if(!Number.isSafeInteger(count)||count<1||count>1000)fail('Cantidad de paraderos inválida.');
    const policy=core.accounts.fares().distance;
    res.json(core.selectFare(count<=policy.shortStops?policy.shortCents:policy.longCents,{distanceAuthorized:true,stopCount:count,routeId:'1287'}));
  }));
  app.patch('/api/accounts/:id/profile', allow('atu'), route((req,res)=>{const account=core.accounts.setProfile(req.params.id,req.body.profile,actor(req.user),req.body.reason);core.notify();res.json(account);}));
  app.get('/api/accounts/:id/reconciliation', allow('atu'), route((req,res)=>res.json(core.accounts.reconciliation(req.params.id))));
  app.get('/api/audit', allow('atu'), (req,res)=>res.json(core.db.prepare('SELECT * FROM domain_audit ORDER BY occurred_at DESC LIMIT 500').all().map(x=>({...x,details:JSON.parse(x.details)}))));
  app.post('/api/inspections', allow('inspector','atu'), route((req,res)=>{
    const {paymentId,passengerId,observations='',stopCount}=req.body;
    if(typeof observations!=='string'||observations.length>1000)fail('Observación inválida.');
    const receipt=typeof paymentId==='string'?core.db.prepare('SELECT response FROM receipts WHERE key=?').get(`pay:${paymentId}`):null;
    const payment=receipt?JSON.parse(receipt.response):null;
    let outcome='INVALID',reason='PAYMENT_NOT_FOUND';
    if(payment){
      reason=passengerId&&payment.passengerId!==passengerId?'ACCOUNT_MISMATCH':payment.status!=='APPROVED'?'PAYMENT_NOT_APPROVED':Number.isSafeInteger(stopCount)&&payment.authorizedStops&&stopCount>payment.authorizedStops?'SEGMENT_EXCEEDED':'VALID_PAYMENT';
      outcome=reason==='VALID_PAYMENT'?'VALID':'INVALID';
    }
    const id=randomUUID(), occurredAt=new Date().toISOString();
    const context={payment,tracking:core.state().tracking,scope:'LABORATORY',validity:'RECORDED_PAYMENT_ONLY'};
    core.db.prepare('INSERT INTO inspections VALUES(?,?,?,?,?,?,?,?,?)').run(id,actor(req.user),payment?.passengerId||null,payment?.id||null,outcome,reason,occurredAt,observations,JSON.stringify(context));
    core.accounts.audit(actor(req.user),'INSPECTION_RECORDED',id,{outcome,reason});
    res.status(201).json({id,outcome,reason,payment,occurredAt,observations,scope:'LABORATORY'});
  }));
  app.get('/api/inspections', allow('inspector','atu'), (req,res)=>res.json(core.db.prepare('SELECT id,inspector,passenger_id,payment_id,outcome,reason,occurred_at,observations FROM inspections ORDER BY occurred_at DESC LIMIT 200').all()));
  return {me,atomicIdentity,hce};
}
