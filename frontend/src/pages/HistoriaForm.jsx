import { useState, useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../services/api';

export default function HistoriaForm() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [clientes, setClientes] = useState([]);
  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [clienteSeleccionado, setClienteSeleccionado] = useState(null);
  const [formData, setFormData] = useState({
    observaciones: '',
    valor: 0,
    tipoPago: 'pago',
    referido: '',
  });
  const [examenes, setExamenes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorDetalle, setErrorDetalle] = useState('');

  useEffect(() => {
    const clienteIdFromUrl = searchParams.get('clienteId');
    fetchClientes(clienteIdFromUrl);
    if (id) fetchHistoria();
  }, [id]);

  const fetchClientes = async (preselectId) => {
    try {
      const res = await api.get('/clientes');
      setClientes(res.data);
      if (preselectId) {
        const c = res.data.find(x => x.id === parseInt(preselectId));
        if (c) setClienteSeleccionado(c);
      }
    } catch (e) { console.error(e); }
  };

  const fetchHistoria = async () => {
    try {
      const res = await api.get(`/historias/${id}`);
      setClienteSeleccionado(res.data.cliente);
      setFormData({
        observaciones: res.data.observaciones || '',
        valor: res.data.valor || 0,
        tipoPago: res.data.tipoPago || 'pago',
        referido: res.data.referido || '',
      });
      setExamenes(res.data.examenes || []);
    } catch (e) { setError('Error al cargar historia'); }
  };

  // Comprime las fotos grandes para que no fallen al guardar; los PDF u otros archivos se suben tal cual
  const comprimirImagen = (file) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const img = new Image();
      img.onload = () => {
        const maxLado = 1600;
        let width = img.width;
        let height = img.height;
        if (width > maxLado || height > maxLado) {
          if (width > height) { height = Math.round(height * maxLado / width); width = maxLado; }
          else { width = Math.round(width * maxLado / height); height = maxLado; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = () => resolve(reader.result);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  const leerArchivo = (file) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files);
    for (const file of files) {
      let dataUrl;
      if (file.type.startsWith('image/')) {
        dataUrl = await comprimirImagen(file);
      } else {
        if (file.size > 4 * 1024 * 1024) {
          setError(`El archivo "${file.name}" es muy grande (máximo 4 MB para PDF). Intente con uno más liviano.`);
          continue;
        }
        dataUrl = await leerArchivo(file);
      }
      setExamenes(prev => [...prev, { nombre: file.name, imagen: dataUrl }]);
    }
    e.target.value = '';
  };

  const quitarExamen = (index) => {
    setExamenes(prev => prev.filter((_, i) => i !== index));
  };

  // Abre el documento en una pestaña nueva. Convierte el dato guardado a archivo real
  // porque el navegador bloquea abrir directamente los enlaces "data:".
  const verDocumento = (dataUrl, nombre) => {
    try {
      const arr = String(dataUrl).split(',');
      const mime = (arr[0].match(/:(.*?);/) || [])[1] || 'application/octet-stream';
      const bstr = atob(arr[1]);
      let n = bstr.length;
      const u8 = new Uint8Array(n);
      while (n--) u8[n] = bstr.charCodeAt(n);
      const blob = new Blob([u8], { type: mime });
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank');
      if (!win) {
        const a = document.createElement('a');
        a.href = url;
        a.download = nombre || 'documento';
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      window.open(dataUrl, '_blank');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!clienteSeleccionado) { setError('Seleccione un paciente'); return; }
    if (!formData.observaciones.trim()) { setError('Escriba las observaciones'); return; }

    setLoading(true);
    setError('');
    setErrorDetalle('');
    try {
      const payload = {
        clienteId: parseInt(clienteSeleccionado.id),
        observaciones: String(formData.observaciones).trim(),
        valor: formData.valor? parseFloat(formData.valor) : 0,
        tipoPago: formData.tipoPago || 'pago',
        referido: formData.referido && formData.referido.trim()!== ''? formData.referido.trim() : null,
        examenes: examenes.filter(ex => ex.imagen).map(ex => ({
          nombre: ex.nombre || 'Examen',
          imagen: ex.imagen
        }))
      };
      if (id) {
        await api.put(`/historias/${id}`, payload);
      } else {
        await api.post('/historias', payload);
      }
      navigate('/historias');
    } catch (err) {
      console.error('ERROR COMPLETO:', err);
      const data = err.response?.data;
      const msg = data?.error || 'Error al guardar historia';
      const details = data?.details || data?.meta || data?.code || err.message || '';
      setError(msg);
      setErrorDetalle(typeof details === 'string'? details : JSON.stringify(details));
    } finally {
      setLoading(false);
    }
  };

  const clientesFiltrados = clientes.filter(c =>
    (c.nombre && c.nombre.toLowerCase().includes(busquedaCliente.toLowerCase())) ||
    (c.cedula && c.cedula.includes(busquedaCliente))
  );

  return (
    <div style={{ padding: '20px', maxWidth: '900px', margin: '0 auto' }}>
      <h2> {id? 'Editar Historia' : 'Nueva Historia'} </h2>
      {error && (
        <div style={{ background: '#fee2e2', color: '#dc2626', padding: '12px', borderRadius: '8px', marginBottom: '16px' }}>
          <div style={{ fontWeight: 'bold' }}>{error}</div>
          {errorDetalle && <div style={{ marginTop: '8px', fontSize: '12px', background: 'white', padding: '8px', borderRadius: '4px' }}>DETALLE: {errorDetalle}</div>}
        </div>
      )}
      <form onSubmit={handleSubmit} style={{ background: 'white', padding: '24px', borderRadius: '12px' }}>
        <div style={{ marginBottom: '20px' }}>
          <label>Paciente *</label>
          {!clienteSeleccionado? (
            <>
              <input type="text" placeholder="Buscar..." value={busquedaCliente} onChange={(e) => setBusquedaCliente(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} />
              {busquedaCliente && (
                <div style={{ border: '1px solid #ddd', maxHeight: '150px', overflowY: 'auto' }}>
                  {clientesFiltrados.slice(0, 10).map(c => (
                    <div key={c.id} onClick={() => { setClienteSeleccionado(c); setBusquedaCliente(''); }} style={{ padding: '10px', cursor: 'pointer' }}>
                      {c.nombre} - CC: {c.cedula}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div style={{ background: '#eff6ff', padding: '12px', borderRadius: '8px', display: 'flex', justifyContent: 'space-between' }}>
              <div><strong>{clienteSeleccionado.nombre}</strong><br /><small>CC: {clienteSeleccionado.cedula}</small></div>
              <button type="button" onClick={() => setClienteSeleccionado(null)}>Cambiar</button>
            </div>
          )}
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label>Observaciones *</label>
          <textarea value={formData.observaciones} onChange={(e) => setFormData({...formData, observaciones: e.target.value })} rows={6} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ccc' }} required />
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold' }}>Documentos adjuntos (exámenes, resultados, fotos, PDF)</label>
          <label style={{ display: 'inline-block', background: '#2563eb', color: 'white', padding: '10px 16px', borderRadius: '8px', cursor: 'pointer' }}>
            📎 Subir documento
            <input type="file" multiple accept="image/*,application/pdf" onChange={handleFileChange} style={{ display: 'none' }} />
          </label>
          <small style={{ display: 'block', color: '#6b7280', marginTop: '6px' }}>Puede subir fotos o PDF desde el computador o el celular. Las fotos se comprimen solas.</small>
          {examenes.length > 0 && (
            <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {examenes.map((ex, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#f3f4f6', padding: '10px', borderRadius: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', overflow: 'hidden' }}>
                    {ex.imagen && ex.imagen.startsWith('data:image') ? (
                      <img src={ex.imagen} alt={ex.nombre} style={{ width: '44px', height: '44px', objectFit: 'cover', borderRadius: '6px' }} />
                    ) : (
                      <span style={{ fontSize: '28px' }}>📄</span>
                    )}
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '360px' }}>{ex.nombre || 'Documento'}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                    <button type="button" onClick={() => verDocumento(ex.imagen, ex.nombre)} style={{ color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer', padding: '6px 10px' }}>Ver</button>
                    <button type="button" onClick={() => quitarExamen(i)} style={{ color: '#dc2626', background: 'none', border: 'none', cursor: 'pointer', padding: '6px 10px' }}>Quitar</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button type="button" onClick={() => navigate('/historias')} style={{ flex: 1, padding: '12px' }}>Cancelar</button>
          <button type="submit" disabled={loading} style={{ flex: 1, padding: '12px', background: '#16a34a', color: 'white' }}>{loading? 'Guardando...' : 'Guardar'}</button>
        </div>
      </form>
    </div>
  );
}
