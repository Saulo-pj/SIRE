const fs=require('node:fs');
const yauzl=require('../sire-pos/node_modules/yauzl');
const apk=process.argv[2];if(!apk)throw new Error('Uso: node scripts/check-apk16k.cjs archivo.apk');
let checked=0,failed=0;
yauzl.open(apk,{lazyEntries:true},(error,zip)=>{
 if(error)throw error;const fd=fs.openSync(apk,'r');
 zip.on('entry',entry=>{
  if(!/^lib\/arm64-v8a\/.*\.so$/.test(entry.fileName)){zip.readEntry();return;}
  zip.openReadStream(entry,(error,stream)=>{
   if(error)throw error;const chunks=[];stream.on('data',chunk=>chunks.push(chunk));stream.on('error',error=>{throw error;});stream.on('end',()=>{
    const elf=Buffer.concat(chunks);if(elf.subarray(0,4).toString('hex')!=='7f454c46'||elf[4]!==2||elf[5]!==1)throw new Error('ELF arm64 invalido');
    const phoff=Number(elf.readBigUInt64LE(32)),size=elf.readUInt16LE(54),count=elf.readUInt16LE(56);let minimum=Infinity;
    for(let i=0;i<count;i++){const offset=phoff+i*size;if(elf.readUInt32LE(offset)===1)minimum=Math.min(minimum,Number(elf.readBigUInt64LE(offset+48)));}
    const local=Buffer.alloc(30);fs.readSync(fd,local,0,30,entry.relativeOffsetOfLocalHeader);const dataOffset=entry.relativeOffsetOfLocalHeader+30+local.readUInt16LE(26)+local.readUInt16LE(28);
    const aligned=minimum>=16384&&(entry.compressionMethod!==0||dataOffset%16384===0);checked++;if(!aligned)failed++;
    console.log(`${aligned?'OK':'FAIL'} ${entry.fileName} ELF=${minimum} ZIP=${entry.compressionMethod===0?dataOffset%16384:'compressed'}`);zip.readEntry();
   });
  });
 });
 zip.on('end',()=>{fs.closeSync(fd);if(!checked||failed){process.exitCode=1;console.error(`Verificacion fallida: ${checked} bibliotecas, ${failed} errores`);}else console.log(`16 KB: ${checked} bibliotecas ARM64 verificadas.`);});
 zip.on('error',error=>{throw error;});
 zip.readEntry();
});

