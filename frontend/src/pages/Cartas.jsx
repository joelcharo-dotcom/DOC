import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import {
  Mail,
  Plus,
  Edit,
  Trash2,
  Calendar,
  Printer,
  Search,
  FileText
} from 'lucide-react';
import ImprimirModal from '../components/ImprimirModal';

export default function Cartas() {
  const [cartas, setCartas] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [imprimirData, setImprimirData] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    const t = setTimeout(() => fetchCartas(), 300);
    return () => clearTimeout(t);
  }, [search]);

  const fetchCartas = async () => {
    try {
      setLoading(true);
      let url = '/cartas';
      if (search) url += `?search=${encodeURIComponent(search)}`;
      const res = await api.get(url);
      setCartas(res.data);
    } catch (error) {
      console.error('Error al cargar cartas:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('¿Está seguro de eliminar esta carta?')) {
      try {
        await api.delete(`/cartas/${id}`);
        fetchCartas();
      } catch (error) {
        alert('Error al eliminar carta');
      }
    }
  };

  const resumen = (texto) => {
const t = (texto || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();    if (t.length <= 160) return t;
    return t.slice(0, 160) + '…';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <Mail className="text-blue-600" />
            Cartas
          </h1>
          <p className="text-gray-500">Escriba y guarde sus cartas con el membrete de la Fundación</p>
        </div>
        <Link to="/cartas/nueva" className="btn-primary bg-blue-600 hover:bg-blue-700 flex items-center gap-2 w-fit">
          <Plus size={20} />
          Nueva Carta
        </Link>
      </div>

      {/* Buscador */}
      <div className="card">
        <div className="relative">
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por título o texto de la carta..."
            className="input-field pr-12"
          />
        </div>
      </div>

      {/* Lista de cartas */}
      <div className="space-y-4">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          </div>
        ) : cartas.length > 0 ? (
          cartas.map((carta) => (
            <div
              key={carta.id}
              className="card hover:shadow-lg transition-shadow border-l-4 border-l-blue-600"
            >
              <div className="flex flex-col md:flex-row md:items-start gap-4">
                <div className="flex-shrink-0 p-2 rounded-full bg-blue-50 text-blue-600">
                  <FileText size={28} />
                </div>

                <div className="flex-1 min-w-0">
                  <h2 className="text-lg font-bold text-gray-800 mb-1">
                    {carta.titulo && carta.titulo.trim() ? carta.titulo : 'Carta sin título'}
                  </h2>
                  <div className="flex flex-wrap items-center gap-3 mb-2">
                    <span className="flex items-center gap-1 text-sm text-gray-500">
                      <Calendar size={14} />
                      {new Date(carta.fecha).toLocaleDateString('es-CO', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric'
                      })}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-gray-600">
                    {resumen(carta.cuerpo)}
                  </p>
                </div>

                <div className="flex items-center gap-2 md:flex-col">
                  <button
                    onClick={() => setImprimirData(carta)}
                    className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                    title="Imprimir"
                  >
                    <Printer size={18} />
                  </button>
                  <button
                    onClick={() => navigate(`/cartas/${carta.id}/editar`)}
                    className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                    title="Editar"
                  >
                    <Edit size={18} />
                  </button>
                  <button
                    onClick={() => handleDelete(carta.id)}
                    className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    title="Eliminar"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="card text-center py-12">
            <Mail size={48} className="mx-auto text-gray-300 mb-4" />
            <p className="text-gray-500">Todavía no ha escrito ninguna carta</p>
            <Link to="/cartas/nueva" className="text-blue-600 hover:text-blue-700 mt-2 inline-block">
              Escribir la primera carta
            </Link>
          </div>
        )}
      </div>

      {/* Contador */}
      {!loading && cartas.length > 0 && (
        <p className="text-gray-500 text-sm text-right">
          Mostrando {cartas.length} carta(s)
        </p>
      )}

      {/* Modal de impresión */}
      {imprimirData && (
        <ImprimirModal
          tipo="carta"
          data={imprimirData}
          onClose={() => setImprimirData(null)}
        />
      )}
    </div>
  );
}
