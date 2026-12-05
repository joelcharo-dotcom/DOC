import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../services/api';
import { StickyNote, Save, ArrowLeft, Calendar, Clock, Bold, List, ListOrdered } from 'lucide-react';

// Fecha local (Colombia) en formato YYYY-MM-DD, sin que se corra de dia por la zona horaria
function fechaLocalHoy() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fechaLocalDe(valor) {
  const d = new Date(valor);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function NotaForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);
  const editorRef = useRef(null);

  const [formData, setFormData] = useState({
    fecha: fechaLocalHoy(),
    hora: new Date().toTimeString().slice(0, 5),
    contenido: '',
    estado: 'abierta'
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isEdit) {
      fetchNota();
    }
  }, [id]);

  const fetchNota = async () => {
    try {
      const res = await api.get(`/notas/${id}`);
      setFormData({
        fecha: fechaLocalDe(res.data.fecha),
        hora: res.data.hora,
        contenido: res.data.contenido || '',
        estado: res.data.estado
      });
      if (editorRef.current) {
        editorRef.current.innerHTML = res.data.contenido || '';
      }
    } catch (error) {
      setError('Error al cargar nota');
    }
  };

  // Aplica negrilla, color o listas al texto seleccionado
  const aplicarFormato = (comando, valor) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    try { document.execCommand('styleWithCSS', false, true); } catch (e) {}
    document.execCommand(comando, false, valor);
    setFormData((prev) => ({ ...prev, contenido: editorRef.current.innerHTML }));
  };

  const onEditorInput = () => {
    if (editorRef.current) {
      setFormData((prev) => ({ ...prev, contenido: editorRef.current.innerHTML }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const textoPlano = editorRef.current ? editorRef.current.innerText.trim() : '';
    if (!textoPlano) {
      setError('Escriba el contenido de la nota');
      return;
    }
    setLoading(true);

    try {
      const data = {
        fecha: new Date(formData.fecha + 'T12:00:00').toISOString(),
        hora: formData.hora,
        contenido: editorRef.current ? editorRef.current.innerHTML : formData.contenido,
        estado: formData.estado
      };

      if (isEdit) {
        await api.put(`/notas/${id}`, data);
      } else {
        await api.post('/notas', data);
      }

      navigate('/notas');
    } catch (error) {
      setError(error.response?.data?.error || 'Error al guardar nota');
    } finally {
      setLoading(false);
    }
  };

  const colores = [
    { nombre: 'Negro', valor: '#111827' },
    { nombre: 'Rojo', valor: '#dc2626' },
    { nombre: 'Azul', valor: '#2563eb' },
    { nombre: 'Verde', valor: '#16a34a' }
  ];

  const btnBarra = 'p-2 rounded-lg hover:bg-gray-200 text-gray-700 transition-colors';

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <style>{`
        .nota-editor:empty:before {
          content: attr(data-placeholder);
          color: #9ca3af;
        }
        .nota-editor ul { list-style: disc; margin: 0 0 0 1.5rem; }
        .nota-editor ol { list-style: decimal; margin: 0 0 0 1.5rem; }
        .nota-editor:focus { outline: none; }
      `}</style>

      {/* Header */}
      <div className="flex items-center gap-4">
        <button
          onClick={() => navigate('/notas')}
          className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <ArrowLeft size={24} />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <StickyNote className="text-orange-500" />
            {isEdit ? 'Editar Nota' : 'Nueva Nota'}
          </h1>
          <p className="text-gray-500">
            {isEdit ? 'Modifique los datos de la nota' : 'Complete los datos de la nueva nota'}
          </p>
        </div>
      </div>

      {/* Formulario */}
      <form onSubmit={handleSubmit} className="card space-y-6">
        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
            {error}
          </div>
        )}

        {/* Fecha y hora */}
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <span className="flex items-center gap-2">
                <Calendar size={16} />
                Fecha *
              </span>
            </label>
            <input
              type="date"
              value={formData.fecha}
              onChange={(e) => setFormData({ ...formData, fecha: e.target.value })}
              className="input-field"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <span className="flex items-center gap-2">
                <Clock size={16} />
                Hora *
              </span>
            </label>
            <input
              type="time"
              value={formData.hora}
              onChange={(e) => setFormData({ ...formData, hora: e.target.value })}
              className="input-field"
              required
            />
          </div>
        </div>

        {/* Contenido con barra de formato */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Nota *
          </label>

          {/* Barra de herramientas */}
          <div className="flex flex-wrap items-center gap-2 mb-2 p-2 bg-gray-50 border border-gray-200 rounded-lg">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => aplicarFormato('bold')}
              className={btnBarra + ' font-bold'}
              title="Negrilla"
            >
              <Bold size={18} />
            </button>

            <span className="w-px h-6 bg-gray-300"></span>

            <span className="text-xs text-gray-500">Color:</span>
            {colores.map((c) => (
              <button
                key={c.valor}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => aplicarFormato('foreColor', c.valor)}
                className="w-6 h-6 rounded-full border-2 border-white shadow ring-1 ring-gray-300"
                style={{ backgroundColor: c.valor }}
                title={c.nombre}
              />
            ))}

            <span className="w-px h-6 bg-gray-300"></span>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => aplicarFormato('insertUnorderedList')}
              className={btnBarra}
              title="Lista con puntos"
            >
              <List size={18} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => aplicarFormato('insertOrderedList')}
              className={btnBarra}
              title="Lista con números"
            >
              <ListOrdered size={18} />
            </button>
          </div>

          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning={true}
            onInput={onEditorInput}
            data-placeholder="Escriba el contenido de la nota..."
            className="nota-editor input-field min-h-[200px] overflow-auto"
            style={{ whiteSpace: 'pre-wrap' }}
          />
        </div>

        {/* Estado (solo en edición) */}
        {isEdit && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Estado
            </label>
            <select
              value={formData.estado}
              onChange={(e) => setFormData({ ...formData, estado: e.target.value })}
              className="input-field"
            >
              <option value="abierta">Abierta</option>
              <option value="cerrada">Cerrada</option>
            </select>
          </div>
        )}

        {/* Botones */}
        <div className="flex gap-3 pt-4">
          <button
            type="button"
            onClick={() => navigate('/notas')}
            className="btn-secondary flex-1"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading}
            className="btn-primary bg-orange-500 hover:bg-orange-600 flex-1 flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                Guardando...
              </>
            ) : (
              <>
                <Save size={20} />
                {isEdit ? 'Actualizar' : 'Guardar'}
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
