import { useState, useEffect } from 'react';
import api from '../services/api';
import { Calendar, Plus, Edit, Trash2, Clock, Phone, User, X, Save, MessageSquare, Printer } from 'lucide-react';
import ImprimirModal from './ImprimirModal';

const HORARIOS = [
  "08:00", "08:30", "09:00", "09:30", "10:00", "10:30",
  "11:00", "11:30", "12:00", "12:30", "13:00", "13:30",
  "14:00", "14:30", "15:00", "15:30",
  "16:00", "16:30", "17:00", "17:30"
];

const TIPOS = ["Consulta", "Control", "Charla", "Reclamar medicamento"];

const ESTADOS = [
  { v: "Pendiente", bg: "bg-yellow-100", tx: "text-yellow-800" },
  { v: "Confirmada", bg: "bg-green-100", tx: "text-green-800" },
  { v: "Atendida", bg: "bg-blue-100", tx: "text-blue-800" },
  { v: "Cancelada", bg: "bg-red-100", tx: "text-red-700" },
  { v: "NO VINO", bg: "bg-pink-100", tx: "text-pink-700" },
  { v: "Volver a agendar", bg: "bg-purple-100", tx: "text-purple-700" },
];

function hoyStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Toma la parte de fecha (YYYY-MM-DD) tal como esta guardada, sin que se corra de dia
function diaDe(iso) {
  return String(iso || '').slice(0, 10);
}

function etiquetaDia(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const fecha = new Date(y, m - 1, d, 12, 0, 0);
  const txt = fecha.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

// Las citas que pide el paciente por internet se guardan como "ocupada"; se muestran como "Pendiente"
function normEstado(estado) {
  if (!estado || estado === 'ocupada' || estado === 'bloqueada') return 'Pendiente';
  return estado;
}

function estiloEstado(estado) {
  const e = ESTADOS.find(x => x.v === normEstado(estado));
  return e ? `${e.bg} ${e.tx}` : 'bg-gray-100 text-gray-600';
}

export default function Citas() {
  const [citas, setCitas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState('proximas'); // proximas | hoy | todas
  const [modal, setModal] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [abiertos, setAbiertos] = useState({});
  const [comentTexto, setComentTexto] = useState({});
  const [imprimir, setImprimir] = useState(null);

  useEffect(() => { cargar(); }, []);

  const cargar = async () => {
    try {
      setLoading(true);
      const r = await api.get('/citas');
      setCitas(Array.isArray(r.data) ? r.data : []);
    } catch (e) {
      console.error('Error al cargar citas:', e);
    } finally {
      setLoading(false);
    }
  };

  const abrirNueva = () => setModal({
    id: null, nombre: '', fecha: hoyStr(), hora: '08:00', motivo: '', estado: 'Pendiente', celular: '', comentario: ''
  });

  const abrirEditar = (c) => setModal({
    id: c.id,
    nombre: c.nombre || '',
    fecha: diaDe(c.fecha) || hoyStr(),
    hora: c.hora || '08:00',
    motivo: c.motivo || '',
    estado: normEstado(c.estado),
    celular: (c.celular && c.celular !== '-') ? c.celular : '',
    comentario: c.cedula || ''
  });

  const guardar = async () => {
    if (!modal.nombre.trim()) return alert('Escriba el nombre del paciente');
    setGuardando(true);
    try {
      if (modal.id) {
        await api.delete(`/citas-publicas/${modal.id}`);
      }
      await api.post('/citas-publicas', {
        fecha: modal.fecha,
        hora: modal.hora,
        nombre: modal.nombre.trim(),
        celular: modal.celular.trim() || '-',
        cedula: (modal.comentario || '').trim(),
        motivo: modal.motivo.trim(),
        estado: modal.estado
      });
      setModal(null);
      await cargar();
    } catch (e) {
      alert('Error al guardar: ' + (e.response?.data?.error || e.message));
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (id) => {
    if (!window.confirm('Esta seguro de eliminar esta cita?')) return;
    try {
      await api.delete(`/citas-publicas/${id}`);
      await cargar();
    } catch (e) {
      alert('Error al eliminar la cita');
    }
  };

  const toggleComentario = (c) => {
    setAbiertos(prev => ({ ...prev, [c.id]: !prev[c.id] }));
    setComentTexto(prev => ({ ...prev, [c.id]: prev[c.id] !== undefined ? prev[c.id] : (c.cedula || '') }));
  };

  const guardarComentario = async (c) => {
    try {
      await api.delete(`/citas-publicas/${c.id}`);
      await api.post('/citas-publicas', {
        fecha: diaDe(c.fecha),
        hora: c.hora,
        nombre: c.nombre,
        celular: c.celular || '-',
        cedula: (comentTexto[c.id] || '').trim(),
        motivo: c.motivo || '',
        estado: c.estado || 'Pendiente'
      });
      await cargar();
    } catch (e) {
      alert('Error al guardar el comentario');
    }
  };

  // Filtrar y ordenar (hoy primero, luego los dias siguientes hacia abajo)
  const hoy = hoyStr();
  let lista = [...citas];
  if (filtro === 'hoy') lista = lista.filter(c => diaDe(c.fecha) === hoy);
  else if (filtro === 'proximas') lista = lista.filter(c => diaDe(c.fecha) >= hoy);
  lista.sort((a, b) => (diaDe(a.fecha) + (a.hora || '')).localeCompare(diaDe(b.fecha) + (b.hora || '')));

  // Agrupar por dia
  const grupos = [];
  lista.forEach(c => {
    const d = diaDe(c.fecha);
    let g = grupos.find(x => x.dia === d);
    if (!g) { g = { dia: d, citas: [] }; grupos.push(g); }
    g.citas.push(c);
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <Calendar className="text-emerald-600" />
            Citas
          </h1>
          <p className="text-gray-500">Agenda del Dr. Jorge - toda la lista</p>
        </div>
        <button onClick={abrirNueva} className="btn-primary bg-emerald-600 hover:bg-emerald-700 flex items-center gap-2 w-fit">
          <Plus size={20} />
          Nueva Cita
        </button>
      </div>

      {/* Filtros */}
      <div className="flex gap-2">
        <button onClick={() => setFiltro('proximas')} className={`px-4 py-2 rounded-lg font-medium transition-colors ${filtro === 'proximas' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>Proximas</button>
        <button onClick={() => setFiltro('hoy')} className={`px-4 py-2 rounded-lg font-medium transition-colors ${filtro === 'hoy' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>Hoy</button>
        <button onClick={() => setFiltro('todas')} className={`px-4 py-2 rounded-lg font-medium transition-colors ${filtro === 'todas' ? 'bg-blue-500 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>Todas</button>
      </div>

      {/* Lista agrupada por dia */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
        </div>
      ) : grupos.length > 0 ? (
        <div className="space-y-6">
          {grupos.map(g => (
            <div key={g.dia}>
              <h2 className="text-sm font-bold text-emerald-700 uppercase tracking-wide mb-2 flex items-center gap-2">
                <Calendar size={16} />
                {etiquetaDia(g.dia)}
              </h2>
              <div className="space-y-2">
                {g.citas.map(c => (
                  <div key={c.id} className="card hover:shadow-lg transition-shadow border-l-4 border-l-emerald-500 py-3">
                    <div className="flex items-start gap-3">
                      <div className="flex-shrink-0 text-center bg-emerald-50 text-emerald-800 rounded-lg px-3 py-2 font-bold flex items-center gap-1">
                        <Clock size={14} />
                        {c.hora}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-gray-800 flex items-center gap-1">
                            <User size={15} className="text-gray-400" />
                            {c.nombre}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${estiloEstado(c.estado)}`}>
                            {normEstado(c.estado)}
                          </span>
                        </div>
                        {c.motivo && <p className="text-gray-600 text-sm mt-1">{c.motivo}</p>}
                        {c.celular && c.celular !== '-' && (
                          <p className="text-gray-500 text-sm mt-1 flex items-center gap-1">
                            <Phone size={13} /> {c.celular}
                          </p>
                        )}
                        <button onClick={() => toggleComentario(c)} className="mt-2 text-xs text-emerald-700 hover:text-emerald-900 flex items-center gap-1 font-medium">
                          <MessageSquare size={14} />
                          Comentario{c.cedula && c.cedula.trim() ? ' •' : ''}
                        </button>
                        {abiertos[c.id] && (
                          <div className="mt-2">
                            <textarea
                              value={comentTexto[c.id] ?? (c.cedula || '')}
                              onChange={e => setComentTexto(prev => ({ ...prev, [c.id]: e.target.value }))}
                              rows={2}
                              placeholder="Anote aqui el tratamiento o medicamento..."
                              className="w-full border border-gray-200 rounded-lg p-2 text-sm"
                            />
                            <button onClick={() => guardarComentario(c)} className="mt-1 text-xs bg-emerald-600 text-white px-3 py-1 rounded-lg hover:bg-emerald-700">Guardar comentario</button>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button onClick={() => setImprimir({ ...c, estado: normEstado(c.estado) })} className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors" title="Imprimir">
                          <Printer size={17} />
                        </button>
                        <button onClick={() => abrirEditar(c)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors" title="Editar">
                          <Edit size={17} />
                        </button>
                        <button onClick={() => eliminar(c.id)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Eliminar">
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card text-center py-12">
          <Calendar size={48} className="mx-auto text-gray-300 mb-4" />
          <p className="text-gray-500">No hay citas {filtro === 'hoy' ? 'para hoy' : filtro === 'proximas' ? 'proximas' : 'registradas'}</p>
          <button onClick={abrirNueva} className="text-emerald-600 hover:text-emerald-700 mt-2 inline-block">Agregar una cita</button>
        </div>
      )}

      {/* Modal nueva / editar */}
      {modal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 overflow-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 my-8">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <Calendar className="text-emerald-600" size={20} />
                {modal.id ? 'Editar Cita' : 'Nueva Cita'}
              </h3>
              <button onClick={() => setModal(null)} className="p-1 hover:bg-gray-100 rounded-lg"><X size={22} /></button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Paciente *</label>
                <input value={modal.nombre} onChange={e => setModal({ ...modal, nombre: e.target.value })} className="input-field" placeholder="Nombre del paciente" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Dia *</label>
                  <input type="date" value={modal.fecha} onChange={e => setModal({ ...modal, fecha: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Hora *</label>
                  <select value={modal.hora} onChange={e => setModal({ ...modal, hora: e.target.value })} className="input-field">
                    {HORARIOS.map(h => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tipo / Motivo</label>
                <div className="flex flex-wrap gap-2 mb-2">
                  {TIPOS.map(t => (
                    <button key={t} type="button" onClick={() => setModal({ ...modal, motivo: t })}
                      className="text-xs px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200">
                      {t}
                    </button>
                  ))}
                </div>
                <input value={modal.motivo} onChange={e => setModal({ ...modal, motivo: e.target.value })} className="input-field" placeholder="Ej: Consulta, Control, Reclamar medicamento..." />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Estado</label>
                <select value={modal.estado} onChange={e => setModal({ ...modal, estado: e.target.value })} className="input-field">
                  {ESTADOS.map(e => <option key={e.v} value={e.v}>{e.v}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Celular</label>
                <input value={modal.celular} onChange={e => setModal({ ...modal, celular: e.target.value })} className="input-field" placeholder="Opcional" />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Comentario (tratamiento / medicamento)</label>
                <textarea value={modal.comentario} onChange={e => setModal({ ...modal, comentario: e.target.value })} rows={3} className="input-field" placeholder="Ej: Tratamiento homeopatico: Nux vomica, Sulfuro, Chamomilla..." />
              </div>
            </div>

            <div className="flex gap-3 mt-5">
              <button onClick={() => setModal(null)} className="btn-secondary flex-1">Cancelar</button>
              <button onClick={guardar} disabled={guardando} className="btn-primary bg-emerald-600 hover:bg-emerald-700 flex-1 flex items-center justify-center gap-2">
                <Save size={18} />
                {guardando ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {imprimir && (
        <ImprimirModal tipo="cita" data={imprimir} onClose={() => setImprimir(null)} />
      )}
    </div>
  );
}
