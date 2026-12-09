import { useEffect, useState } from 'react';
import { MessageCircle, Mail, Paperclip, Info } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { linkWhatsapp } from '../../lib/etiquetas';
import { Campo, Interruptor, Modal, PantallaCarga, Spinner } from '../ui';
import { Opciones } from '../ui/extra';

const TITULOS = {
  mantenimiento: 'Avisar mantenimiento',
  documentos: 'Avisar vencimiento de documentación',
  turno: 'Recordar turno',
  orden_lista: 'Avisar que está listo',
  presupuesto: 'Enviar presupuesto',
  compra: 'Enviar pedido al proveedor',
};

/**
 * Prepara el mensaje con la plantilla, deja editarlo y lo manda por
 * WhatsApp (abre wa.me y lo registra) o por email (SMTP, con PDF adjunto).
 * Sin SMTP configurado, el email se abre en el programa de correo (mailto).
 */
export default function ModalAviso({ tipo, id, onCerrar, onEnviado }) {
  const toast = useToast();
  const [datos, setDatos] = useState(null);
  const [canal, setCanal] = useState('whatsapp');
  const [destino, setDestino] = useState('');
  const [asunto, setAsunto] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [adjuntar, setAdjuntar] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api
      .get(`/notificaciones/preparar/${tipo}/${id}`)
      .then((d) => {
        setDatos(d);
        setAsunto(d.asunto);
        setMensaje(d.mensaje);
        const c = d.telefono ? 'whatsapp' : d.email ? 'email' : 'whatsapp';
        setCanal(c);
        setDestino(c === 'whatsapp' ? d.telefono || '' : d.email || '');
      })
      .catch((e) => setError(e.message));
  }, [tipo, id]);

  const cambiarCanal = (c) => {
    setCanal(c);
    setDestino(c === 'whatsapp' ? datos?.telefono || '' : datos?.email || '');
  };

  const base = { tipo, entidad_id: Number(id), cliente_id: datos?.cliente_id ?? null, destino, asunto, mensaje };

  const enviar = async () => {
    if (!destino.trim()) return toast.error(canal === 'whatsapp' ? 'Falta el teléfono' : 'Falta el email');
    setEnviando(true);
    try {
      if (canal === 'whatsapp') {
        const link = linkWhatsapp(destino, mensaje);
        if (!link) throw new Error('Teléfono inválido');
        // Se abre antes del await para que el navegador no lo bloquee
        const ventana = window.open(link, '_blank');
        if (ventana) ventana.opener = null;
        await api.post('/notificaciones/whatsapp', base);
        if (!ventana) window.location.href = link;
        toast.ok('Mensaje listo en WhatsApp');
      } else if (datos.smtp) {
        await api.post('/notificaciones/email', { ...base, adjuntar: !!datos.adjunto && adjuntar });
        toast.ok('Email enviado');
      } else {
        window.location.href = `mailto:${encodeURIComponent(destino)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(mensaje)}`;
      }
      onEnviado?.();
      onCerrar();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={TITULOS[tipo] || 'Enviar aviso'}
      ancho="max-w-xl"
      pie={
        datos && (
          <>
            <button className="btn-secondary" onClick={onCerrar}>
              Cancelar
            </button>
            <button className="btn-primary" onClick={enviar} disabled={enviando}>
              {enviando ? <Spinner className="h-4 w-4 text-white" /> : canal === 'whatsapp' ? <MessageCircle className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
              {canal === 'whatsapp' ? 'Abrir WhatsApp' : datos.smtp ? 'Enviar email' : 'Abrir correo'}
            </button>
          </>
        )
      }
    >
      {error ? (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{error}</p>
      ) : !datos ? (
        <PantallaCarga />
      ) : (
        <div className="space-y-4">
          {datos.destinatario && (
            <p className="text-sm text-slate-500">
              Para <span className="font-medium text-slate-800 dark:text-slate-200">{datos.destinatario}</span>
            </p>
          )}
          <Opciones
            columnas="grid-cols-2"
            valor={canal}
            onCambiar={cambiarCanal}
            opciones={[
              { valor: 'whatsapp', label: 'WhatsApp', icono: MessageCircle },
              { valor: 'email', label: 'Email', icono: Mail },
            ]}
          />
          <Campo
            label={canal === 'whatsapp' ? 'Teléfono / WhatsApp' : 'Email'}
            type={canal === 'whatsapp' ? 'tel' : 'email'}
            inputMode={canal === 'whatsapp' ? 'tel' : 'email'}
            value={destino}
            onChange={(e) => setDestino(e.target.value)}
            ayuda={canal === 'whatsapp' && !datos.telefono ? 'El cliente no tiene teléfono cargado' : canal === 'email' && !datos.email ? 'No tiene email cargado' : undefined}
          />
          {canal === 'email' && <Campo label="Asunto" value={asunto} onChange={(e) => setAsunto(e.target.value)} />}
          <Campo label="Mensaje" as="textarea" rows={8} value={mensaje} onChange={(e) => setMensaje(e.target.value)} />
          {canal === 'email' && datos.smtp && datos.adjunto && (
            <Interruptor
              checked={adjuntar}
              onChange={setAdjuntar}
              label={
                <span className="inline-flex items-center gap-1.5">
                  <Paperclip className="h-4 w-4" /> Adjuntar {datos.adjunto}
                </span>
              }
            />
          )}
          {canal === 'email' && !datos.smtp && (
            <p className="flex gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800/60">
              <Info className="h-4 w-4 shrink-0" />
              El envío automático de emails no está configurado: se va a abrir tu programa de correo con el mensaje armado.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
