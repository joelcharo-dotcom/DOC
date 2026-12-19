// ===== CONEXION SOLO DE LECTURA PARA CLAUDE (servidor MCP) =====
// Permite que Claude consulte notas, citas, pacientes, historias y formulas
// cuando el doctor se lo pide. SOLO LEE: aqui no hay nada que cree, cambie
// o borre datos.
//
// Seguridad:
// - Queda APAGADA mientras no exista la variable de entorno MCP_TOKEN en Vercel.
// - La clave (MCP_TOKEN) nunca se escribe en el codigo. Debe ser larga y al azar
//   (por ejemplo 48 caracteres o mas).
// - La clave se puede enviar en la direccion (/api/mcp/<clave>) o en el
//   encabezado "Authorization: Bearer <clave>".
// - No se envian fotos ni imagenes de examenes, solo texto.

const crypto = require('crypto');

const SERVER_INFO = { name: 'sistema-medico-fundamufa', version: '1.0.0' };
const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_ITEMS = 50;

function tokenOk(given) {
  const expected = process.env.MCP_TOKEN || '';
  if (expected.length < 32 || !given) return false;
  const a = crypto.createHash('sha256').update(String(given)).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function texto(v) { return (v === undefined || v === null) ? '' : String(v); }
function contiene(campo, s) { return texto(campo).toLowerCase().indexOf(s) !== -1; }
function limite(n) {
  const x = parseInt(n, 10);
  if (!x || x < 1) return 20;
  return Math.min(x, MAX_ITEMS);
}
function dia(f) {
  if (!f) return null;
  const s = String(f);
  const d = s.indexOf('T') !== -1 ? new Date(s) : new Date(s + 'T00:00:00.000Z');
  return isNaN(d.getTime()) ? null : d;
}
// Datos del paciente sin la foto
function pacienteSinFoto(c) {
  if (!c) return null;
  return { id: c.id, nombre: c.nombre, cedula: c.cedula, telefono: c.telefono, direccion: c.direccion };
}

const TOOLS = [
  {
    name: 'buscar_notas',
    description: 'Busca en las notas del doctor. Sin texto de busqueda devuelve las mas recientes.',
    inputSchema: {
      type: 'object',
      properties: {
        buscar: { type: 'string', description: 'Palabras a buscar dentro de la nota' },
        estado: { type: 'string', description: 'abierta o cerrada (opcional)' },
        limite: { type: 'integer', description: 'Cuantas notas devolver (maximo 50)' }
      }
    }
  },
  {
    name: 'ver_nota',
    description: 'Muestra una nota completa por su numero (id).',
    inputSchema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] }
  },
  {
    name: 'ver_citas',
    description: 'Lista las citas de la agenda entre dos fechas (AAAA-MM-DD). Sin fechas, muestra las proximas.',
    inputSchema: {
      type: 'object',
      properties: {
        desde: { type: 'string', description: 'Fecha inicial AAAA-MM-DD' },
        hasta: { type: 'string', description: 'Fecha final AAAA-MM-DD (incluida)' },
        limite: { type: 'integer' }
      }
    }
  },
  {
    name: 'buscar_pacientes',
    description: 'Busca pacientes por nombre o cedula.',
    inputSchema: {
      type: 'object',
      properties: { buscar: { type: 'string' }, limite: { type: 'integer' } },
      required: ['buscar']
    }
  },
  {
    name: 'ver_paciente',
    description: 'Muestra los datos de un paciente con la lista de sus historias y formulas (resumen).',
    inputSchema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] }
  },
  {
    name: 'ver_historia',
    description: 'Muestra una historia clinica completa por su numero (id), sin las imagenes de examenes.',
    inputSchema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] }
  },
  {
    name: 'ver_formulas',
    description: 'Lista formulas con sus medicamentos. Se puede filtrar por nombre o cedula del paciente.',
    inputSchema: {
      type: 'object',
      properties: { buscar: { type: 'string' }, limite: { type: 'integer' } }
    }
  }
];

async function runTool(prisma, name, args) {
  args = args || {};
  if (name === 'buscar_notas') {
    const where = { estado: args.estado ? String(args.estado) : { not: 'carta' } };
    let notas = await prisma.nota.findMany({ where: where, orderBy: { createdAt: 'desc' } });
    notas = notas.filter(function (n) { return n.estado !== 'carta'; });
    const s = texto(args.buscar).trim().toLowerCase();
    if (s) notas = notas.filter(function (n) { return contiene(n.contenido, s); });
    return notas.slice(0, limite(args.limite));
  }
  if (name === 'ver_nota') {
    const n = await prisma.nota.findUnique({ where: { id: parseInt(args.id, 10) } });
    if (!n || n.estado === 'carta') return { error: 'Nota no encontrada' };
    return n;
  }
  if (name === 'ver_citas') {
    const desde = dia(args.desde) || dia(new Date().toISOString().slice(0, 10));
    const hasta = dia(args.hasta);
    const fecha = { gte: desde };
    if (hasta) fecha.lt = new Date(hasta.getTime() + 24 * 60 * 60 * 1000);
    const citas = await prisma.cita.findMany({ where: { fecha: fecha }, orderBy: [{ fecha: 'asc' }, { hora: 'asc' }] });
    return citas.slice(0, limite(args.limite));
  }
  if (name === 'buscar_pacientes') {
    const s = texto(args.buscar).trim().toLowerCase();
    if (!s) return { error: 'Escriba un nombre o una cedula' };
    const clientes = await prisma.cliente.findMany({ orderBy: { nombre: 'asc' } });
    return clientes
      .filter(function (c) { return contiene(c.nombre, s) || contiene(c.cedula, s); })
      .slice(0, limite(args.limite))
      .map(pacienteSinFoto);
  }
  if (name === 'ver_paciente') {
    const id = parseInt(args.id, 10);
    const c = await prisma.cliente.findUnique({ where: { id: id } });
    if (!c) return { error: 'Paciente no encontrado' };
    const historias = await prisma.historia.findMany({
      where: { clienteId: id }, orderBy: { fecha: 'desc' },
      select: { id: true, fecha: true, diagnostico: true, proximaCita: true }
    });
    const formulas = await prisma.formula.findMany({ where: { clienteId: id }, orderBy: { fecha: 'desc' }, select: { id: true, fecha: true } });
    return Object.assign(pacienteSinFoto(c), { historias: historias, formulas: formulas });
  }
  if (name === 'ver_historia') {
    const h = await prisma.historia.findUnique({
      where: { id: parseInt(args.id, 10) },
      include: { cliente: true, examenes: { select: { id: true, nombre: true, createdAt: true } } }
    });
    if (!h) return { error: 'Historia no encontrada' };
    return Object.assign({}, h, { cliente: pacienteSinFoto(h.cliente) });
  }
  if (name === 'ver_formulas') {
    const formulas = await prisma.formula.findMany({ orderBy: { fecha: 'desc' }, include: { cliente: true, items: true } });
    const s = texto(args.buscar).trim().toLowerCase();
    const lista = s ? formulas.filter(function (f) { return f.cliente && (contiene(f.cliente.nombre, s) || contiene(f.cliente.cedula, s)); }) : formulas;
    return lista.slice(0, limite(args.limite)).map(function (f) {
      return { id: f.id, fecha: f.fecha, paciente: pacienteSinFoto(f.cliente), medicamentos: f.items.map(function (i) { return { nombre: i.nombre, cantidad: i.cantidad, unidad: i.unidad }; }) };
    });
  }
  return undefined;
}

function rpcResult(id, result) { return { jsonrpc: '2.0', id: id, result: result }; }
function rpcError(id, code, message) { return { jsonrpc: '2.0', id: id === undefined ? null : id, error: { code: code, message: message } }; }

async function handleMessage(prisma, msg) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError(msg && msg.id, -32600, 'Invalid Request');
  const isNotification = msg.id === undefined || msg.id === null;
  if (isNotification) return null;
  const p = msg.params || {};
  switch (msg.method) {
    case 'initialize': {
      const v = SUPPORTED_VERSIONS.indexOf(p.protocolVersion) !== -1 ? p.protocolVersion : SUPPORTED_VERSIONS[0];
      return rpcResult(msg.id, {
        protocolVersion: v,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: 'Sistema medico del Dr. Jorge Charrasquiel (FUNDAMUFA). Solo lectura: notas, citas, pacientes, historias y formulas.'
      });
    }
    case 'ping':
      return rpcResult(msg.id, {});
    case 'tools/list':
      return rpcResult(msg.id, { tools: TOOLS });
    case 'tools/call': {
      const tool = TOOLS.find(function (t) { return t.name === p.name; });
      if (!tool) return rpcError(msg.id, -32602, 'Herramienta desconocida: ' + texto(p.name));
      try {
        const data = await runTool(prisma, p.name, p.arguments);
        const isError = !!(data && data.error);
        return rpcResult(msg.id, { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], isError: isError });
      } catch (e) {
        return rpcResult(msg.id, { content: [{ type: 'text', text: 'Error al leer los datos.' }], isError: true });
      }
    }
    default:
      return rpcError(msg.id, -32601, 'Method not found');
  }
}

function register(app, prisma) {
  async function handler(req, res) {
    res.set('Cache-Control', 'no-store');
    const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!tokenOk(req.params.token || bearer)) return res.status(404).json({ error: 'No encontrado' });
    if (req.method !== 'POST') return res.status(405).set('Allow', 'POST').end();
    const body = req.body;
    if (Array.isArray(body)) return res.status(400).json(rpcError(null, -32600, 'Batch no soportado'));
    const out = await handleMessage(prisma, body);
    if (out === null) return res.status(202).end();
    return res.json(out);
  }
  app.all('/api/mcp/:token', handler);
  app.all('/api/mcp', handler);
}

module.exports = { register: register, handleMessage: handleMessage, TOOLS: TOOLS };
