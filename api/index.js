const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage() });

function buildDbUrl() {
  let u = process.env.DATABASE_URL || '';
  if (u && u.indexOf('pgbouncer=') === -1) {
    u += (u.indexOf('?') === -1 ? '?' : '&') + 'pgbouncer=true&connection_limit=1';
  }
  return u;
}
const DB_URL = buildDbUrl();
const prisma = DB_URL ? new PrismaClient({ datasources: { db: { url: DB_URL } } }) : new PrismaClient();
const app = express();
const JWT_SECRET = process.env.JWT_SECRET || 'fundamufa_secret_2026';

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// La contrasena NO queda escrita en el codigo: solo se guarda su huella cifrada (hash SHA-256).
// Asi, aunque alguien vea el codigo, no puede descubrir la clave. Acepta mayus/minus.
const PASS_SALT = 'fmf-2026-sal';
const PASS_HASH = '5501257f58d1bda7b105f4f3fec770aea17b41491a3f2dee5e9e9967c91922e6';
function handleLogin(usuario, password) {
  const ADMIN_USER = process.env.ADMIN_USER || 'admin';
  const u = String(usuario || '').trim().toLowerCase();
  const p = String(password || '').trim();
  if (u !== ADMIN_USER.toLowerCase()) return null;
  const okUser = { usuario: { id: 'admin', usuario: ADMIN_USER, nombre: 'Administrador' } };
  // Si hay una contrasena definida en el entorno de Vercel, se usa esa.
  if (process.env.ADMIN_PASSWORD) {
    return p.toLowerCase() === String(process.env.ADMIN_PASSWORD).toLowerCase() ? okUser : null;
  }
  // Si no, se compara contra la huella cifrada.
  const hash = crypto.createHash('sha256').update(p.toLowerCase() + PASS_SALT).digest('hex');
  return hash === PASS_HASH ? okUser : null;
}

app.post('/api/login', (req, res) => {
  const body = req.body || {};
  const r = handleLogin(body.usuario, body.password);
  if (!r) return res.status(401).json({ error: 'Credenciales invalidas' });
  const token = jwt.sign({ usuario: r.usuario }, JWT_SECRET, { expiresIn: '8h' });
  return res.json({ token, usuario: r.usuario });
});
app.post('/api/auth/login', (req, res) => {
  const body = req.body || {};
  const r = handleLogin(body.usuario, body.password);
  if (!r) return res.status(401).json({ error: 'Credenciales invalidas' });
  const token = jwt.sign({ usuario: r.usuario }, JWT_SECRET, { expiresIn: '8h' });
  return res.json({ token, usuario: r.usuario });
});
app.get('/api/auth/me', (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'No token' });
  try { const d = jwt.verify(token, JWT_SECRET); return res.json({ usuario: d.usuario }); } catch { return res.status(401).json({ error: 'Token invalido' }); }
});
app.get('/api/auth/users', (req, res) => {
  res.json([{ id: 'admin', usuario: 'admin', nombre: 'Administrador' }]);
});

function auth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'No token' });
  try { jwt.verify(token, JWT_SECRET); next(); } catch { return res.status(401).json({ error: 'Token invalido' }); }
}

function parseFecha(f) {
  if (!f) return new Date();
  const s = String(f);
  if (s.indexOf('T') !== -1) return new Date(s);
  return new Date(s + 'T00:00:00.000Z');
}

function clienteSearchFilter(list, search) {
  const s = (search || '').toString().trim().toLowerCase();
  if (!s) return list;
  return list.filter(function (c) {
    const nom = (c && c.nombre ? c.nombre : '').toLowerCase();
    const ced = (c && c.cedula ? c.cedula : '').toLowerCase();
    return nom.indexOf(s) !== -1 || ced.indexOf(s) !== -1;
  });
}

async function getClientesConContadores(search) {
  let clientes = [];
  if (prisma.cliente) {
    clientes = await prisma.cliente.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { historias: true, formulas: true } } }
    }).catch(async () => await prisma.cliente.findMany({ orderBy: { createdAt: 'desc' } }));
  } else if (prisma.paciente) {
    clientes = await prisma.paciente.findMany({ orderBy: { createdAt: 'desc' } }).catch(() => []);
  }
  return clienteSearchFilter(clientes, search);
}

app.get('/api/pacientes', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const data = await getClientesConContadores(req.query.search);
    res.json(data);
  } catch (e) { res.json([]); }
});
app.get('/api/clientes', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const data = await getClientesConContadores(req.query.search);
    res.json(data);
  } catch (e) { res.json([]); }
});

app.get('/api/clientes/:id', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const id = parseInt(req.params.id);
    const cliente = await prisma.cliente.findUnique({
      where: { id: id },
      include: { _count: { select: { historias: true, formulas: true } } }
    });
    if (!cliente) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json(cliente);
  } catch (e) { res.status(500).json({ error: 'Error al obtener cliente: ' + e.message }); }
});
app.get('/api/pacientes/:id', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const id = parseInt(req.params.id);
    const cliente = await prisma.cliente.findUnique({ where: { id: id } });
    if (!cliente) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json(cliente);
  } catch (e) { res.status(500).json({ error: 'Error al obtener cliente: ' + e.message }); }
});

app.post('/api/pacientes', upload.single('foto'), auth, async (req, res) => {
  try {
    const b = req.body || {};
    const nombreFinal = b.nombre || b.nombreCompleto || b.nombre_completo || 'Sin nombre';
    const cedulaFinal = b.cedula || b.documento || '';
    const telefonoFinal = b.telefono || '';
    const direccionFinal = b.direccion || '';
    let created;
    if (prisma.cliente) {
      created = await prisma.cliente.create({ data: { nombre: String(nombreFinal), cedula: String(cedulaFinal), telefono: String(telefonoFinal), direccion: String(direccionFinal) } });
    } else if (prisma.paciente) {
      created = await prisma.paciente.create({ data: { nombre: String(nombreFinal), cedula: String(cedulaFinal), telefono: String(telefonoFinal), direccion: String(direccionFinal) } });
    }
    res.json(created);
  } catch (e) {
    res.status(500).json({ error: 'Error al guardar cliente: ' + e.message });
  }
});

app.post('/api/clientes', upload.single('foto'), auth, async (req, res) => {
  try {
    const b = req.body || {};
    const nombreFinal = b.nombre || b.nombreCompleto || b.nombre_completo || 'Sin nombre';
    const cedulaFinal = b.cedula || b.documento || '';
    const telefonoFinal = b.telefono || '';
    const direccionFinal = b.direccion || '';
    let created;
    if (prisma.cliente) {
      created = await prisma.cliente.create({ data: { nombre: String(nombreFinal), cedula: String(cedulaFinal), telefono: String(telefonoFinal), direccion: String(direccionFinal) } });
    } else if (prisma.paciente) {
      created = await prisma.paciente.create({ data: { nombre: String(nombreFinal), cedula: String(cedulaFinal), telefono: String(telefonoFinal), direccion: String(direccionFinal) } });
    }
    res.json(created);
  } catch (e) {
    res.status(500).json({ error: 'Error al guardar cliente: ' + e.message });
  }
});

app.put('/api/pacientes/:id', upload.single('foto'), auth, async (req, res) => {
  try {
    const b = req.body || {};
    const data = {};
    if (b.nombre !== undefined) data.nombre = String(b.nombre);
    if (b.cedula !== undefined) data.cedula = String(b.cedula);
    if (b.telefono !== undefined) data.telefono = String(b.telefono);
    if (b.direccion !== undefined) data.direccion = String(b.direccion);
    const updated = await prisma.cliente.update({ where: { id: parseInt(req.params.id) }, data });
    res.json(updated);
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.put('/api/clientes/:id', upload.single('foto'), auth, async (req, res) => {
  try {
    const b = req.body || {};
    const data = {};
    if (b.nombre !== undefined) data.nombre = String(b.nombre);
    if (b.cedula !== undefined) data.cedula = String(b.cedula);
    if (b.telefono !== undefined) data.telefono = String(b.telefono);
    if (b.direccion !== undefined) data.direccion = String(b.direccion);
    const updated = await prisma.cliente.update({ where: { id: parseInt(req.params.id) }, data });
    res.json(updated);
  } catch (e) { res.status(500).json({ error: 'Error al actualizar cliente: ' + e.message }); }
});
app.delete('/api/clientes/:id', auth, async (req, res) => {
  try {
    await prisma.cliente.delete({ where: { id: parseInt(req.params.id) } });
    res.json({ message: 'Cliente eliminado correctamente' });
  } catch (e) { res.status(500).json({ error: 'Error al eliminar cliente: ' + e.message }); }
});

app.get('/api/agenda', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    let data = [];
    if (prisma.cita) data = await prisma.cita.findMany({ orderBy: { fecha: 'desc' } }).catch(()=> []);
    res.json(data);
  } catch { res.json([]); }
});
app.get('/api/citas', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    let data = [];
    if (prisma.cita) data = await prisma.cita.findMany({ orderBy: { fecha: 'desc' } }).catch(()=> []);
    res.json(data);
  } catch { res.json([]); }
});

// ===== CITAS PUBLICAS (agenda del Dr. y agendamiento de pacientes) - sin login =====
app.get('/api/citas-publicas', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    if (!prisma.cita) return res.json([]);
    const fecha = (req.query.fecha || '').toString();
    let where = {};
    if (fecha) {
      const start = parseFecha(fecha);
      const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      where = { fecha: { gte: start, lt: end } };
    }
    const citas = await prisma.cita.findMany({ where: where, orderBy: { hora: 'asc' } });
    res.json(citas);
  } catch (e) {
    res.json([]);
  }
});

app.post('/api/citas-publicas', async (req, res) => {
  try {
    if (!prisma.cita) return res.status(500).json({ error: 'Citas no disponible' });
    const b = req.body || {};
    if (!b.fecha || !b.hora || !b.nombre || !b.celular) return res.status(400).json({ error: 'Nombre, celular, fecha y hora son obligatorios' });
    const cita = await prisma.cita.create({
      data: {
        fecha: parseFecha(b.fecha),
        hora: String(b.hora),
        nombre: String(b.nombre),
        cedula: b.cedula ? String(b.cedula) : null,
        celular: String(b.celular),
        motivo: b.motivo ? String(b.motivo) : null,
        estado: b.estado ? String(b.estado) : 'ocupada'
      }
    });
    res.status(201).json(cita);
  } catch (e) {
    res.status(500).json({ error: 'Error al guardar cita: ' + e.message });
  }
});

app.delete('/api/citas-publicas/:id', async (req, res) => {
  try {
    if (!prisma.cita) return res.status(500).json({ error: 'Citas no disponible' });
    await prisma.cita.delete({ where: { id: parseInt(req.params.id) } });
    res.json({ message: 'Cita eliminada correctamente' });
  } catch (e) {
    res.status(500).json({ error: 'Error al eliminar cita: ' + e.message });
  }
});

app.get('/api/historias', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    let data = [];
    if (prisma.historia) data = await prisma.historia.findMany({ include: { cliente: true }, orderBy: { createdAt: 'desc' } }).catch(()=> prisma.historia.findMany({ orderBy: { createdAt: 'desc' } }));
    const search = (req.query.search || '').toString().trim().toLowerCase();
    if (search) {
      data = data.filter(function (h) {
        const nom = (h.cliente && h.cliente.nombre ? h.cliente.nombre : '').toLowerCase();
        const ced = (h.cliente && h.cliente.cedula ? h.cliente.cedula : '').toLowerCase();
        return nom.indexOf(search) !== -1 || ced.indexOf(search) !== -1;
      });
    }
    res.json(data);
  } catch { res.json([]); }
});

app.get('/api/historias/:id', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const id = parseInt(req.params.id);
    const historia = await prisma.historia.findUnique({ where: { id: id }, include: { cliente: true, examenes: true } });
    if (!historia) return res.status(404).json({ error: 'Historia no encontrada' });
    res.json(historia);
  } catch (e) { res.status(500).json({ error: 'Error al obtener historia: ' + e.message }); }
});

app.post('/api/historias', auth, async (req, res) => {
  try {
    const b = req.body || {};
    const clienteId = parseInt(b.clienteId);
    if (!clienteId || !b.observaciones || !String(b.observaciones).trim()) return res.status(400).json({ error: 'Paciente y observaciones son requeridos' });
    const examenes = Array.isArray(b.examenes) ? b.examenes : [];
    const historia = await prisma.historia.create({
      data: {
        clienteId: clienteId,
        fecha: b.fecha ? new Date(b.fecha) : new Date(),
        observaciones: String(b.observaciones),
        valor: (b.valor !== undefined && b.valor !== null && b.valor !== '') ? parseFloat(b.valor) : 0,
        tipoPago: b.tipoPago ? String(b.tipoPago) : 'pago',
        referido: (b.referido !== undefined && b.referido !== null && String(b.referido).trim() !== '') ? String(b.referido) : null,
        examenes: {
          create: examenes.filter(function (e) { return e && e.imagen; }).map(function (e) {
            return { nombre: e.nombre ? String(e.nombre) : 'Examen', imagen: String(e.imagen) };
          })
        }
      },
      include: { cliente: true, examenes: true }
    });
    res.status(201).json(historia);
  } catch (e) { res.status(500).json({ error: 'Error al crear historia: ' + e.message }); }
});

app.put('/api/historias/:id', auth, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const b = req.body || {};
    const examenes = Array.isArray(b.examenes) ? b.examenes : [];
    await prisma.examen.deleteMany({ where: { historiaId: id } });
    const data = {};
    if (b.clienteId !== undefined) data.clienteId = parseInt(b.clienteId);
    if (b.observaciones !== undefined) data.observaciones = String(b.observaciones);
    if (b.valor !== undefined) data.valor = (b.valor !== null && b.valor !== '') ? parseFloat(b.valor) : 0;
    if (b.tipoPago !== undefined) data.tipoPago = b.tipoPago ? String(b.tipoPago) : 'pago';
    if (b.referido !== undefined) data.referido = (b.referido !== null && String(b.referido).trim() !== '') ? String(b.referido) : null;
    if (b.fecha !== undefined) data.fecha = new Date(b.fecha);
    data.examenes = {
      create: examenes.filter(function (e) { return e && e.imagen; }).map(function (e) {
        return { nombre: e.nombre ? String(e.nombre) : 'Examen', imagen: String(e.imagen) };
      })
    };
    const historia = await prisma.historia.update({ where: { id: id }, data: data, include: { cliente: true, examenes: true } });
    res.json(historia);
  } catch (e) { res.status(500).json({ error: 'Error al actualizar historia: ' + e.message }); }
});

app.delete('/api/historias/:id', auth, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    await prisma.examen.deleteMany({ where: { historiaId: id } });
    await prisma.historia.delete({ where: { id: id } });
    res.json({ message: 'Historia eliminada correctamente' });
  } catch (e) { res.status(500).json({ error: 'Error al eliminar historia: ' + e.message }); }
});

// ===== FORMULAS (lista con nombre + medicamentos, y guardar/editar/eliminar) =====
app.get('/api/formulas', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const formulas = await prisma.formula.findMany({ orderBy: { createdAt: 'desc' } });
    const clientes = await prisma.cliente.findMany();
    const items = await prisma.formulaItem.findMany();
    let data = formulas.map(function (f) {
      return Object.assign({}, f, {
        cliente: clientes.find(function (c) { return c.id === f.clienteId; }) || null,
        items: items.filter(function (i) { return i.formulaId === f.id; })
      });
    });
    const search = (req.query.search || '').toString().trim().toLowerCase();
    if (search) {
      data = data.filter(function (f) {
        const nom = (f.cliente && f.cliente.nombre ? f.cliente.nombre : '').toLowerCase();
        const ced = (f.cliente && f.cliente.cedula ? f.cliente.cedula : '').toLowerCase();
        return nom.indexOf(search) !== -1 || ced.indexOf(search) !== -1;
      });
    }
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: 'Error al obtener formulas: ' + e.message });
  }
});

app.get('/api/formulas/:id', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const id = parseInt(req.params.id);
    const formula = await prisma.formula.findUnique({ where: { id: id } });
    if (!formula) return res.status(404).json({ error: 'Formula no encontrada' });
    const cliente = await prisma.cliente.findUnique({ where: { id: formula.clienteId } }).catch(function () { return null; });
    const items = await prisma.formulaItem.findMany({ where: { formulaId: id } });
    res.json(Object.assign({}, formula, { cliente: cliente, items: items }));
  } catch (e) {
    res.status(500).json({ error: 'Error al obtener formula: ' + e.message });
  }
});

app.post('/api/formulas', auth, async (req, res) => {
  try {
    const b = req.body || {};
    const clienteId = parseInt(b.clienteId);
    const items = Array.isArray(b.items) ? b.items : [];
    if (!clienteId || items.length === 0) return res.status(400).json({ error: 'Cliente e items son requeridos' });
    const validItems = items.filter(function (it) { return it && it.nombre && String(it.nombre).trim(); });
    const formula = await prisma.formula.create({
      data: {
        clienteId: clienteId,
        fecha: b.fecha ? new Date(b.fecha) : new Date(),
        items: {
          create: validItems.map(function (it) {
            return { nombre: String(it.nombre), cantidad: parseInt(it.cantidad) || 1, unidad: it.unidad ? String(it.unidad) : 'FRASCOS' };
          })
        }
      },
      include: { items: true }
    });
    res.status(201).json(formula);
  } catch (e) {
    res.status(500).json({ error: 'Error al crear formula: ' + e.message });
  }
});

app.put('/api/formulas/:id', auth, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const b = req.body || {};
    const items = Array.isArray(b.items) ? b.items : [];
    const validItems = items.filter(function (it) { return it && it.nombre && String(it.nombre).trim(); });
    await prisma.formulaItem.deleteMany({ where: { formulaId: id } });
    const formula = await prisma.formula.update({
      where: { id: id },
      data: {
        fecha: b.fecha ? new Date(b.fecha) : undefined,
        items: {
          create: validItems.map(function (it) {
            return { nombre: String(it.nombre), cantidad: parseInt(it.cantidad) || 1, unidad: it.unidad ? String(it.unidad) : 'FRASCOS' };
          })
        }
      },
      include: { items: true }
    });
    res.json(formula);
  } catch (e) {
    res.status(500).json({ error: 'Error al actualizar formula: ' + e.message });
  }
});

app.delete('/api/formulas/:id', auth, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    await prisma.formulaItem.deleteMany({ where: { formulaId: id } });
    await prisma.formula.delete({ where: { id: id } });
    res.json({ message: 'Formula eliminada correctamente' });
  } catch (e) {
    res.status(500).json({ error: 'Error al eliminar formula: ' + e.message });
  }
});

// ===== FACTURAS (lista, detalle, guardar, editar, eliminar) =====
function prepararItemsFactura(items) {
  const arr = Array.isArray(items) ? items : [];
  const validos = arr.filter(function (it) { return it && it.descripcion && String(it.descripcion).trim(); });
  return validos.map(function (it) {
    const cantidad = parseInt(it.cantidad) || 1;
    const precioUnitario = parseFloat(it.precioUnitario) || 0;
    return { cantidad: cantidad, descripcion: String(it.descripcion), precioUnitario: precioUnitario, total: cantidad * precioUnitario };
  });
}

app.get('/api/facturas', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    let data = [];
    if (prisma.factura) data = await prisma.factura.findMany({ include: { cliente: true, items: true }, orderBy: { createdAt: 'desc' } }).catch(()=> prisma.factura.findMany({ orderBy: { createdAt: 'desc' } }));
    res.json(data);
  } catch { res.json([]); }
});

app.get('/api/facturas/:id', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const id = parseInt(req.params.id);
    const factura = await prisma.factura.findUnique({ where: { id: id }, include: { cliente: true, items: true } });
    if (!factura) return res.status(404).json({ error: 'Factura no encontrada' });
    res.json(factura);
  } catch (e) { res.status(500).json({ error: 'Error al obtener factura: ' + e.message }); }
});

app.post('/api/facturas', auth, async (req, res) => {
  try {
    const b = req.body || {};
    const clienteId = parseInt(b.clienteId);
    const prepared = prepararItemsFactura(b.items);
    if (!clienteId || prepared.length === 0) return res.status(400).json({ error: 'Cliente e items son requeridos' });
    const total = prepared.reduce(function (s, i) { return s + i.total; }, 0);
    const last = await prisma.factura.findFirst({ orderBy: { numero: 'desc' } }).catch(function () { return null; });
    const numero = (last && last.numero ? last.numero : 0) + 1;
    const factura = await prisma.factura.create({
      data: {
        numero: numero,
        clienteId: clienteId,
        fecha: b.fecha ? parseFecha(b.fecha) : new Date(),
        vencimiento: b.vencimiento ? parseFecha(b.vencimiento) : null,
        total: total,
        saldo: total,
        items: { create: prepared }
      },
      include: { cliente: true, items: true }
    });
    res.status(201).json(factura);
  } catch (e) {
    res.status(500).json({ error: 'Error al crear factura: ' + e.message });
  }
});

app.put('/api/facturas/:id', auth, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const b = req.body || {};
    const prepared = prepararItemsFactura(b.items);
    const total = prepared.reduce(function (s, i) { return s + i.total; }, 0);
    await prisma.facturaItem.deleteMany({ where: { facturaId: id } });
    const factura = await prisma.factura.update({
      where: { id: id },
      data: {
        clienteId: b.clienteId ? parseInt(b.clienteId) : undefined,
        fecha: b.fecha ? parseFecha(b.fecha) : undefined,
        vencimiento: b.vencimiento ? parseFecha(b.vencimiento) : null,
        total: total,
        saldo: total,
        items: { create: prepared }
      },
      include: { cliente: true, items: true }
    });
    res.json(factura);
  } catch (e) {
    res.status(500).json({ error: 'Error al actualizar factura: ' + e.message });
  }
});

app.delete('/api/facturas/:id', auth, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    await prisma.facturaItem.deleteMany({ where: { facturaId: id } });
    await prisma.factura.delete({ where: { id: id } });
    res.json({ message: 'Factura eliminada correctamente' });
  } catch (e) {
    res.status(500).json({ error: 'Error al eliminar factura: ' + e.message });
  }
});

// ===== NOTAS (lista con filtro y busqueda, guardar, editar, cerrar/abrir, eliminar) =====
app.get('/api/notas', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    if (!prisma.nota) return res.json([]);
    const estado = (req.query.estado || '').toString().trim();
    let where = {};
    if (estado) where.estado = estado; else where.estado = { not: 'carta' };
    let notas = await prisma.nota.findMany({ where: where, orderBy: { createdAt: 'desc' } });
    notas = notas.filter(function (n) { return n.estado !== 'carta'; });
    const search = (req.query.search || '').toString().trim().toLowerCase();
    if (search) notas = notas.filter(function (n) { return (n.contenido || '').toLowerCase().indexOf(search) !== -1; });
    res.json(notas);
  } catch (e) { res.json([]); }
});

app.get('/api/notas/:id', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const nota = await prisma.nota.findUnique({ where: { id: parseInt(req.params.id) } });
    if (!nota) return res.status(404).json({ error: 'Nota no encontrada' });
    res.json(nota);
  } catch (e) { res.status(500).json({ error: 'Error al obtener nota: ' + e.message }); }
});

app.post('/api/notas', auth, async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.contenido || !String(b.contenido).trim()) return res.status(400).json({ error: 'El contenido es obligatorio' });
    const nota = await prisma.nota.create({
      data: {
        fecha: b.fecha ? new Date(b.fecha) : new Date(),
        hora: b.hora ? String(b.hora) : '',
        contenido: String(b.contenido),
        estado: b.estado ? String(b.estado) : 'abierta'
      }
    });
    res.status(201).json(nota);
  } catch (e) { res.status(500).json({ error: 'Error al crear nota: ' + e.message }); }
});

app.put('/api/notas/:id', auth, async (req, res) => {
  try {
    const b = req.body || {};
    const data = {};
    if (b.fecha !== undefined) data.fecha = new Date(b.fecha);
    if (b.hora !== undefined) data.hora = String(b.hora);
    if (b.contenido !== undefined) data.contenido = String(b.contenido);
    if (b.estado !== undefined) data.estado = String(b.estado);
    const nota = await prisma.nota.update({ where: { id: parseInt(req.params.id) }, data: data });
    res.json(nota);
  } catch (e) { res.status(500).json({ error: 'Error al actualizar nota: ' + e.message }); }
});

app.delete('/api/notas/:id', auth, async (req, res) => {
  try {
    await prisma.nota.delete({ where: { id: parseInt(req.params.id) } });
    res.json({ message: 'Nota eliminada correctamente' });
  } catch (e) { res.status(500).json({ error: 'Error al eliminar nota: ' + e.message }); }
});

// ===== CARTAS (hoja con membrete para escribir, guardar, editar, imprimir) =====
// Se guardan en la tabla de Notas con estado "carta". El contenido guarda
// un JSON { titulo, cuerpo } para poder separar el asunto del texto de la carta.
function parseCarta(n) {
  let titulo = '';
  let cuerpo = n && n.contenido ? n.contenido : '';
  try {
    const o = JSON.parse(n.contenido);
    if (o && typeof o === 'object') {
      titulo = o.titulo ? String(o.titulo) : '';
      cuerpo = o.cuerpo !== undefined ? String(o.cuerpo) : '';
    }
  } catch (e) { /* carta vieja sin JSON: todo el contenido es el cuerpo */ }
  return Object.assign({}, n, { titulo: titulo, cuerpo: cuerpo });
}

app.get('/api/cartas', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    if (!prisma.nota) return res.json([]);
    let cartas = await prisma.nota.findMany({ where: { estado: 'carta' }, orderBy: { createdAt: 'desc' } });
    let data = cartas.map(parseCarta);
    const search = (req.query.search || '').toString().trim().toLowerCase();
    if (search) {
      data = data.filter(function (c) {
        return (c.titulo || '').toLowerCase().indexOf(search) !== -1 ||
               (c.cuerpo || '').toLowerCase().indexOf(search) !== -1;
      });
    }
    res.json(data);
  } catch (e) { res.json([]); }
});

app.get('/api/cartas/:id', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const nota = await prisma.nota.findUnique({ where: { id: parseInt(req.params.id) } });
    if (!nota) return res.status(404).json({ error: 'Carta no encontrada' });
    res.json(parseCarta(nota));
  } catch (e) { res.status(500).json({ error: 'Error al obtener carta: ' + e.message }); }
});

app.post('/api/cartas', auth, async (req, res) => {
  try {
    const b = req.body || {};
    const titulo = b.titulo ? String(b.titulo) : '';
    const cuerpo = b.cuerpo !== undefined ? String(b.cuerpo) : String(b.contenido || '');
    if (!titulo.trim() && !cuerpo.trim()) return res.status(400).json({ error: 'Escriba la carta' });
    const nota = await prisma.nota.create({
      data: {
        fecha: b.fecha ? new Date(b.fecha) : new Date(),
        hora: b.hora ? String(b.hora) : new Date().toTimeString().slice(0, 5),
        contenido: JSON.stringify({ titulo: titulo, cuerpo: cuerpo }),
        estado: 'carta'
      }
    });
    res.status(201).json(parseCarta(nota));
  } catch (e) { res.status(500).json({ error: 'Error al guardar carta: ' + e.message }); }
});

app.put('/api/cartas/:id', auth, async (req, res) => {
  try {
    const b = req.body || {};
    const data = {};
    if (b.titulo !== undefined || b.cuerpo !== undefined) {
      const titulo = b.titulo !== undefined ? String(b.titulo) : '';
      const cuerpo = b.cuerpo !== undefined ? String(b.cuerpo) : '';
      data.contenido = JSON.stringify({ titulo: titulo, cuerpo: cuerpo });
    }
    if (b.fecha !== undefined) data.fecha = new Date(b.fecha);
    if (b.hora !== undefined) data.hora = String(b.hora);
    data.estado = 'carta';
    const nota = await prisma.nota.update({ where: { id: parseInt(req.params.id) }, data: data });
    res.json(parseCarta(nota));
  } catch (e) { res.status(500).json({ error: 'Error al actualizar carta: ' + e.message }); }
});

app.delete('/api/cartas/:id', auth, async (req, res) => {
  try {
    await prisma.nota.delete({ where: { id: parseInt(req.params.id) } });
    res.json({ message: 'Carta eliminada correctamente' });
  } catch (e) { res.status(500).json({ error: 'Error al eliminar carta: ' + e.message }); }
});

app.get('/api/health', (req, res) => res.json({ ok: true, version: 'V20-SEGURIDAD' }));
module.exports = app;

app.get('/api/factura-diag3', async function (req, res) {
  try {
    const cli = await prisma.cliente.findFirst();
    if (!cli) return res.json({ error: 'no cliente' });
    const prepared = prepararItemsFactura([{ cantidad: '2', descripcion: 'DIAG3', precioUnitario: '60000' }]);
    const total = prepared.reduce(function (s, i) { return s + i.total; }, 0);
    const f = await prisma.factura.create({
      data: { numero: 999999, clienteId: cli.id, fecha: new Date(), total: total, saldo: total, items: { create: prepared } },
      include: { items: true }
    });
    const stored = (f.items || []).map(function (i) { return { cantidad: i.cantidad, precio: i.precioUnitario, total: i.total }; });
    await prisma.facturaItem.deleteMany({ where: { facturaId: f.id } });
    await prisma.factura.delete({ where: { id: f.id } });
    res.json({ prepared: prepared, stored: stored });
  } catch (e) { res.json({ error: e.message }); }
});

app.get('/api/factura-diag4', async function (req, res) {
  try {
    const cols = await prisma.$queryRawUnsafe("SELECT column_name, column_default, data_type FROM information_schema.columns WHERE table_name ILIKE 'facturaitem' ORDER BY ordinal_position");
    res.json({ cols: cols });
  } catch (e) { res.json({ error: e.message }); }
});
