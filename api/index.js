const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const app = express();
const JWT_SECRET = process.env.JWT_SECRET || 'fundamufa_secret_2026';

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

function handleLogin(usuario, password) {
  if (usuario === 'admin' && password === 'fundamufa2026') return { usuario: { id: 'admin', usuario: 'admin', nombre: 'Administrador' } };
  if (usuario === 'jorge' && password === 'jorge123') return { usuario: { id: 'jorge', usuario: 'jorge', nombre: 'Jorge' } };
  return null;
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
  res.json([{ id: 'admin', usuario: 'admin', nombre: 'Administrador' }, { id: 'jorge', usuario: 'jorge', nombre: 'Jorge' }]);
});

function auth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'No token' });
  try { jwt.verify(token, JWT_SECRET); next(); } catch { return res.status(401).json({ error: 'Token invalido' }); }
}

async function dealloc() {
  await prisma.$executeRawUnsafe('DEALLOCATE ALL').catch(()=>{});
}

async function safeFind(modelNames, orderBy, include) {
  for (const name of modelNames) {
    try {
      if (prisma[name]) {
        await dealloc();
        const data = await prisma[name].findMany({ orderBy, include }).catch(async () => await prisma[name].findMany({ orderBy }));
        return data;
      }
    } catch (e) {}
  }
  return [];
}

app.get('/api/pacientes', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const data = await safeFind(['cliente','Cliente','paciente','Paciente'], { createdAt: 'desc' });
  res.json(data);
});
app.get('/api/clientes', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const data = await safeFind(['cliente','Cliente','paciente','Paciente'], { createdAt: 'desc' });
  res.json(data);
});

app.post('/api/pacientes', auth, async (req, res) => {
  try {
    await dealloc();
    const b = req.body || {};
    const nombreFinal = b.nombre || b.nombreCompleto || b.nombre_completo || 'Sin nombre';
    const cedulaFinal = b.cedula || b.documento || '';
    const telefonoFinal = b.telefono || '';
    const direccionFinal = b.direccion || '';
    const emailFinal = b.email || b.correo || '';
    let created;
    if (prisma.cliente) {
      created = await prisma.cliente.create({ data: { nombre: String(nombreFinal), cedula: String(cedulaFinal), telefono: String(telefonoFinal), direccion: String(direccionFinal), email: String(emailFinal) } });
    } else if (prisma.paciente) {
      created = await prisma.paciente.create({ data: { nombre: String(nombreFinal), cedula: String(cedulaFinal), telefono: String(telefonoFinal), direccion: String(direccionFinal) } });
    }
    res.json(created);
  } catch (e) {
    res.status(500).json({ error: 'Error al guardar cliente: ' + e.message });
  }
});

app.post('/api/clientes', auth, async (req, res) => {
  try {
    await dealloc();
    const b = req.body || {};
    const nombreFinal = b.nombre || b.nombreCompleto || b.nombre_completo || 'Sin nombre';
    const cedulaFinal = b.cedula || b.documento || '';
    const telefonoFinal = b.telefono || '';
    const direccionFinal = b.direccion || '';
    const emailFinal = b.email || b.correo || '';
    let created;
    if (prisma.cliente) {
      created = await prisma.cliente.create({ data: { nombre: String(nombreFinal), cedula: String(cedulaFinal), telefono: String(telefonoFinal), direccion: String(direccionFinal), email: String(emailFinal) } });
    } else if (prisma.paciente) {
      created = await prisma.paciente.create({ data: { nombre: String(nombreFinal), cedula: String(cedulaFinal), telefono: String(telefonoFinal), direccion: String(direccionFinal) } });
    }
    res.json(created);
  } catch (e) {
    res.status(500).json({ error: 'Error al guardar cliente: ' + e.message });
  }
});

app.put('/api/pacientes/:id', auth, async (req, res) => {
  try {
    await dealloc();
    const data = req.body || {};
    let updated;
    if (prisma.cliente) updated = await prisma.cliente.update({ where: { id: req.params.id }, data });
    else if (prisma.paciente) updated = await prisma.paciente.update({ where: { id: req.params.id }, data });
    res.json(updated);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/agenda', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await dealloc();
    let data = [];
    if (prisma.agenda) data = await prisma.agenda.findMany({ include: { paciente: true, cliente: true }, orderBy: { fecha: 'desc' } }).catch(()=> prisma.agenda.findMany({ orderBy: { fecha: 'desc' } }));
    else if (prisma.cita) data = await prisma.cita.findMany({ include: { paciente: true, cliente: true }, orderBy: { fecha: 'desc' } }).catch(()=> prisma.cita.findMany({ orderBy: { fecha: 'desc' } }));
    res.json(data);
  } catch { res.json([]); }
});
app.get('/api/citas', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await dealloc();
    let data = [];
    if (prisma.cita) data = await prisma.cita.findMany({ include: { paciente: true, cliente: true }, orderBy: { fecha: 'desc' } }).catch(()=> prisma.cita.findMany({ orderBy: { fecha: 'desc' } }));
    else if (prisma.agenda) data = await prisma.agenda.findMany({ include: { paciente: true, cliente: true }, orderBy: { fecha: 'desc' } }).catch(()=> prisma.agenda.findMany({ orderBy: { fecha: 'desc' } }));
    res.json(data);
  } catch { res.json([]); }
});
app.get('/api/historias', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await dealloc();
    let data = [];
    if (prisma.historia) data = await prisma.historia.findMany({ include: { cliente: true }, orderBy: { createdAt: 'desc' } }).catch(()=> prisma.historia.findMany({ orderBy: { createdAt: 'desc' } }));
    res.json(data);
  } catch { res.json([]); }
});

// ===== FORMULAS (reparado: lista con nombre + medicamentos, y guardar/editar/eliminar) =====
app.get('/api/formulas', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await dealloc();
    const formulas = await prisma.formula.findMany({ orderBy: { createdAt: 'desc' } });
    await dealloc();
    const clientes = await prisma.cliente.findMany();
    await dealloc();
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
    await dealloc();
    const id = parseInt(req.params.id);
    const formula = await prisma.formula.findUnique({ where: { id: id } });
    if (!formula) return res.status(404).json({ error: 'Formula no encontrada' });
    await dealloc();
    const cliente = await prisma.cliente.findUnique({ where: { id: formula.clienteId } }).catch(function () { return null; });
    await dealloc();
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
    await dealloc();
    const formula = await prisma.formula.create({ data: { clienteId: clienteId, fecha: b.fecha ? new Date(b.fecha) : new Date() } });
    for (let k = 0; k < items.length; k++) {
      const it = items[k] || {};
      if (!it.nombre || !String(it.nombre).trim()) continue;
      await dealloc();
      await prisma.formulaItem.create({ data: { nombre: String(it.nombre), cantidad: parseInt(it.cantidad) || 1, unidad: it.unidad ? String(it.unidad) : 'FRASCOS', formulaId: formula.id } });
    }
    await dealloc();
    const savedItems = await prisma.formulaItem.findMany({ where: { formulaId: formula.id } });
    res.status(201).json(Object.assign({}, formula, { items: savedItems }));
  } catch (e) {
    res.status(500).json({ error: 'Error al crear formula: ' + e.message });
  }
});

app.put('/api/formulas/:id', auth, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const b = req.body || {};
    const items = Array.isArray(b.items) ? b.items : [];
    await dealloc();
    await prisma.formulaItem.deleteMany({ where: { formulaId: id } });
    await dealloc();
    await prisma.formula.update({ where: { id: id }, data: { fecha: b.fecha ? new Date(b.fecha) : undefined } });
    for (let k = 0; k < items.length; k++) {
      const it = items[k] || {};
      if (!it.nombre || !String(it.nombre).trim()) continue;
      await dealloc();
      await prisma.formulaItem.create({ data: { nombre: String(it.nombre), cantidad: parseInt(it.cantidad) || 1, unidad: it.unidad ? String(it.unidad) : 'FRASCOS', formulaId: id } });
    }
    await dealloc();
    const savedItems = await prisma.formulaItem.findMany({ where: { formulaId: id } });
    await dealloc();
    const formula = await prisma.formula.findUnique({ where: { id: id } });
    res.json(Object.assign({}, formula, { items: savedItems }));
  } catch (e) {
    res.status(500).json({ error: 'Error al actualizar formula: ' + e.message });
  }
});

app.delete('/api/formulas/:id', auth, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    await dealloc();
    await prisma.formulaItem.deleteMany({ where: { formulaId: id } });
    await dealloc();
    await prisma.formula.delete({ where: { id: id } });
    res.json({ message: 'Formula eliminada correctamente' });
  } catch (e) {
    res.status(500).json({ error: 'Error al eliminar formula: ' + e.message });
  }
});

app.get('/api/facturas', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await dealloc();
    let data = [];
    if (prisma.factura) data = await prisma.factura.findMany({ include: { cliente: true }, orderBy: { createdAt: 'desc' } }).catch(()=> prisma.factura.findMany({ orderBy: { createdAt: 'desc' } }));
    res.json(data);
  } catch { res.json([]); }
});

app.get('/api/health', (req, res) => res.json({ ok: true, version: 'V8-FORMULAS-FIX', auth: 'admin/fundamufa2026' }));
module.exports = app;
