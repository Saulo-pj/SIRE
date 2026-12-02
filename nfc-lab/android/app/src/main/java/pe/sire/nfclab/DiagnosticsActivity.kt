package pe.sire.nfclab

import android.app.Activity
import android.content.ComponentName
import android.nfc.NfcAdapter
import android.nfc.cardemulation.CardEmulation
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.TextView

class DiagnosticsActivity : Activity() {
    private lateinit var view: TextView
    private val handler = Handler(Looper.getMainLooper())
    private val adapter by lazy { NfcAdapter.getDefaultAdapter(this) }
    private val update = object : Runnable {
        override fun run() {
            view.text = "SIRE NFC · Laboratorio\nSin cobros ni vínculo de cuenta\n\n" +
                "NFC: ${if (adapter?.isEnabled == true) "activado" else "desactivado/no disponible"}\n\n" +
                getSharedPreferences("sire_lab", MODE_PRIVATE).getString("last", "Acerca el teléfono desbloqueado al RC522.")
            handler.postDelayed(this, 500)
        }
    }
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        view = TextView(this).apply { textSize = 17f; setPadding(24, 48, 24, 24) }
        setContentView(view)
    }
    override fun onResume() {
        super.onResume()
        adapter?.let { CardEmulation.getInstance(it).setPreferredService(this, ComponentName(this, SireApduService::class.java)) }
        handler.post(update)
    }
    override fun onPause() {
        handler.removeCallbacks(update)
        adapter?.let { CardEmulation.getInstance(it).unsetPreferredService(this) }
        super.onPause()
    }
}

