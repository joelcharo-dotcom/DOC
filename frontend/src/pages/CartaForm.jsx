import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../services/api';
import { Mail, Save, ArrowLeft, Calendar } from 'lucide-react';

// Membrete (encabezado) de la Fundación que aparece arriba de la carta
function Membrete() {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        borderBottom: '2px solid #8B4513',
        paddingBottom: '10px',
        marginBottom: '15px',
        fontFamily: 'serif'
      }}
    >
      <div style={{ width: '90px', marginRight: '15px', flexShrink: 0 }}>
        <img src="/logoo.png" alt="FUNDAMUFA" style={{ width: '85px', height: 'auto' }} />
      </div>
      <div style={{ flex: 1, textAlign: 'center' }}>
        <h1 style={{ fontSize: '16px', fontWeight: 'bold', color: '#8B0000', margin: '0 0 3px 0' }}>
          FUNDACIÓN HUÉSPED MUJER Y FAMILIA
        </h1>
        <p style={{ fontSize: '13px', fontWeight: 'bold', margin: '2px 0' }}>JORGE CHARRASQUIEL RODRÍGUEZ</p>
        <p style={{ fontSize: '11px', margin: '2px 0' }}>NIT 900.351.001-8</p>
        <p style={{ fontSize: '10px', margin: '2px 0' }}>Carrera 50 N.52-89 Avenida Palace — Edificio Nutibara Express</p>
        <p style={{ fontSize: '10px', margin: '2px 0' }}>Oficina 722 - Séptimo Piso — Medellín, Colombia</p>
        <p style={{ fontSize: '10px', margin: '2px 0' }}>Celulares: 313 666 7479 — 320 633 2233</p>
      </div>
    </div>
  );
}

export default function CartaForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const [formData, setFormData] = useState({
    fecha: new Date().toISOString().split('T')[0],
    titulo: '',
    cuerpo: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isEdit) fetchCarta();
  }, [id]);

  const fetchCarta = async () => {
    try {
      const res = await api.get(`/cartas/${id}`);
      setFormData({
        fecha: new Date(res.data.fecha).toISOString().split('T')[0],
        titulo: res.data.titulo || '',
        cuerpo: res.data.cuerpo || ''
      });
    } catch (error) {
      setError('Error al cargar la carta');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = {
        fecha: new Date(formData.fecha).toISOString(),
        titulo: formData.titulo,
        cuerpo: formData.cuerpo
      };
      if (isEdit) {
        await api.put(`/cartas/${id}`, data);
      } else {
        await api.post('/cartas', data);
      }
      navigate('/cartas');
    } catch (error) {
      setError(error.response?.data?.error || 'Error al guardar la carta');
    } finally {
      setLoading(false);
    }
  };

  const fechaLarga = () => {
    try {
      const d = new Date(formData.fecha + 'T00:00:00');
      return d.toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
    } catch (e) {
      return '';
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <button
          onClick={() => navigate('/cartas')}
          className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <ArrowLeft size={24} />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <Mail className="text-blue-600" />
            {isEdit ? 'Editar Carta' : 'Nueva Carta'}
          </h1>
          <p className="text-gray-500">
            {isEdit ? 'Modifique el texto de la carta' : 'Escriba su carta con el membrete de la Fundación'}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
            {error}
          </div>
        )}

        {/* Hoja de la carta con membrete */}
        <div className="card">
          <div className="bg-white border rounded-lg p-6 shadow-inner">
            {/* Membrete fijo (así se verá arriba de la carta) */}
            <Membrete />

            {/* Fecha visible en la carta */}
            <p style={{ textAlign: 'right', fontFamily: 'serif', fontSize: '12px', margin: '0 0 15px 0', color: '#333' }}>
              Medellín, {fechaLarga()}
            </p>

            {/* Título / Asunto */}
            <input
              type="text"
              value={formData.titulo}
              onChange={(e) => setFormData({ ...formData, titulo: e.target.value })}
              placeholder="Título o asunto de la carta (ejemplo: Carta de recomendación)"
              className="w-full text-center font-bold text-gray-800 border-0 border-b border-gray-200 focus:border-blue-500 focus:ring-0 outline-none mb-4 pb-2"
              style={{ fontFamily: 'serif', fontSize: '15px' }}
            />

            {/* Cuerpo de la carta */}
            <textarea
              value={formData.cuerpo}
              onChange={(e) => setFormData({ ...formData, cuerpo: e.target.value })}
              placeholder="Escriba aquí el texto de su carta..."
              className="w-full border border-gray-200 rounded-lg p-4 focus:border-blue-500 focus:ring-0 outline-none resize-y"
              style={{ fontFamily: 'serif', fontSize: '14px', lineHeight: '1.7', minHeight: '320px' }}
              required
            />
          </div>
        </div>

        {/* Fecha de la carta (control) */}
        <div className="card">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            <span className="flex items-center gap-2">
              <Calendar size={16} />
              Fecha de la carta
            </span>
          </label>
          <input
            type="date"
            value={formData.fecha}
            onChange={(e) => setFormData({ ...formData, fecha: e.target.value })}
            className="input-field max-w-xs"
            required
          />
        </div>

        {/* Botones */}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => navigate('/cartas')}
            className="btn-secondary flex-1"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading}
            className="btn-primary bg-blue-600 hover:bg-blue-700 flex-1 flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                Guardando...
              </>
            ) : (
              <>
                <Save size={20} />
                {isEdit ? 'Actualizar carta' : 'Guardar carta'}
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
