require('dotenv').config();
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');
const { Pool } = require('pg');

if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
  console.error('Configure DATABASE_URL e JWT_SECRET no arquivo .env.');
  process.exit(1);
}
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
const PORT = Number(process.env.PORT || 3000);

function tokenFor(user) {
  return jwt.sign({ id: user.id, role: user.role, name: user.name, email: user.email }, process.env.JWT_SECRET, { expiresIn: '12h' });
}
function auth(req, res, next) {
  const header = req.headers.authorization || '';
  try {
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch { return res.status(401).json({ error: 'Faça login para continuar.' }); }
}
function roles(...allowed) {
  return (req, res, next) => allowed.includes(req.user.role) ? next() : res.status(403).json({ error: 'Você não tem permissão para esta ação.' });
}
const slugify = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') + '-' + crypto.randomBytes(3).toString('hex');

app.get('/api/health', async (req,res) => {
  try { const r = await pool.query('SELECT current_database() AS database'); res.json({ ok:true, database:r.rows[0].database }); }
  catch { res.status(503).json({ ok:false, error:'Banco de dados indisponível.' }); }
});

app.post('/api/auth/register', async (req,res) => {
  try {
    const { name, email, password } = req.body;
    if (!name?.trim() || !email?.includes('@') || !password || password.length < 8) return res.status(400).json({error:'Informe nome, e-mail válido e senha com pelo menos 8 caracteres.'});
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query('INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id,name,email,role', [name.trim(),email.trim().toLowerCase(),hash,'customer']);
    const user = result.rows[0];
    res.status(201).json({ token:tokenFor(user), user });
  } catch(e) { res.status(e.code === '23505' ? 409 : 500).json({error:e.code === '23505' ? 'Este e-mail já está cadastrado.' : 'Não foi possível criar a conta.'}); }
});
app.post('/api/auth/login', async (req,res) => {
  const { email, password } = req.body;
  const r = await pool.query('SELECT id,name,email,password_hash,role FROM users WHERE email=$1', [(email||'').trim().toLowerCase()]);
  if (!r.rowCount || !await bcrypt.compare(password||'', r.rows[0].password_hash)) return res.status(401).json({error:'E-mail ou senha incorretos.'});
  const { password_hash, ...user } = r.rows[0];
  res.json({token:tokenFor(user),user});
});
app.get('/api/auth/me', auth, async (req,res) => {
  const r = await pool.query('SELECT id,name,email,role FROM users WHERE id=$1',[req.user.id]);
  if (!r.rowCount) return res.status(404).json({error:'Conta não encontrada.'});
  res.json({user:r.rows[0]});
});

app.get('/api/events', async (req,res) => {
  const { q, city, category } = req.query;
  const params=[]; let where = "e.status='published'";
  if(q){ params.push(`%${q}%`); where += ` AND (e.title ILIKE $${params.length} OR e.description ILIKE $${params.length})`; }
  if(city){ params.push(`%${city}%`); where += ` AND e.city ILIKE $${params.length}`; }
  if(category){ params.push(category); where += ` AND e.category=$${params.length}`; }
  const r=await pool.query(`SELECT e.*, u.name AS organizer_name,
    (SELECT MIN(price) FROM ticket_types tt WHERE tt.event_id=e.id AND tt.active=true) AS starting_price
    FROM events e JOIN users u ON u.id=e.organizer_id WHERE ${where} ORDER BY e.starts_at ASC`,params);
  res.json(r.rows);
});
app.get('/api/events/:id', async (req,res) => {
  const r=await pool.query(`SELECT e.*,u.name AS organizer_name FROM events e JOIN users u ON u.id=e.organizer_id WHERE e.id=$1 AND e.status='published'`,[req.params.id]);
  if(!r.rowCount) return res.status(404).json({error:'Evento não encontrado.'});
  const tickets=await pool.query('SELECT id,name,description,price,quantity_total-quantity_sold AS available,sale_starts_at,sale_ends_at FROM ticket_types WHERE event_id=$1 AND active=true ORDER BY price',[req.params.id]);
  res.json({...r.rows[0],ticket_types:tickets.rows});
});
app.post('/api/events', auth, roles('admin','organizer'), async (req,res) => {
  const {title,description,category,venue,address,city,state,starts_at,ends_at,image_url,status}=req.body;
  if(!title || !description || !venue || !city || !starts_at) return res.status(400).json({error:'Preencha título, descrição, local, cidade e data.'});
  const r=await pool.query(`INSERT INTO events(organizer_id,title,slug,description,category,venue,address,city,state,starts_at,ends_at,image_url,status)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [req.user.id,title,slugify(title),description,category||'Geral',venue,address||null,city,state||null,starts_at,ends_at||null,image_url||null,status==='published'?'published':'draft']);
  res.status(201).json(r.rows[0]);
});
app.get('/api/manage/events', auth, roles('admin','organizer'), async (req,res) => {
  const params=[]; let condition='';
  if(req.user.role!=='admin'){params.push(req.user.id);condition='WHERE e.organizer_id=$1';}
  const r=await pool.query(`SELECT e.*,(SELECT COUNT(*) FROM orders o WHERE o.event_id=e.id AND o.status='paid') AS paid_orders,
    (SELECT COALESCE(SUM(o.total),0) FROM orders o WHERE o.event_id=e.id AND o.status='paid') AS revenue
    FROM events e ${condition} ORDER BY e.created_at DESC`,params);
  res.json(r.rows);
});
app.patch('/api/events/:id/status', auth, roles('admin','organizer'), async (req,res) => {
  const status=req.body.status;
  if(!['draft','published','cancelled'].includes(status)) return res.status(400).json({error:'Status inválido.'});
  const r=await pool.query(`UPDATE events SET status=$1 WHERE id=$2 AND ($3='admin' OR organizer_id=$4) RETURNING *`,[status,req.params.id,req.user.role,req.user.id]);
  if(!r.rowCount) return res.status(404).json({error:'Evento não encontrado ou sem permissão.'});
  res.json(r.rows[0]);
});
app.post('/api/events/:id/tickets', auth, roles('admin','organizer'), async (req,res) => {
  const {name,description,price,quantity_total,sale_starts_at,sale_ends_at}=req.body;
  if(!name || !Number.isFinite(Number(price)) || Number(price)<0 || !Number.isInteger(Number(quantity_total)) || Number(quantity_total)<1) return res.status(400).json({error:'Informe nome, preço válido e quantidade maior que zero.'});
  const own=await pool.query("SELECT id FROM events WHERE id=$1 AND ($2='admin' OR organizer_id=$3)",[req.params.id,req.user.role,req.user.id]);
  if(!own.rowCount) return res.status(404).json({error:'Evento não encontrado ou sem permissão.'});
  const r=await pool.query(`INSERT INTO ticket_types(event_id,name,description,price,quantity_total,sale_starts_at,sale_ends_at)
    VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[req.params.id,name,description||null,price,quantity_total,sale_starts_at||null,sale_ends_at||null]);
  res.status(201).json(r.rows[0]);
});
app.get('/api/orders/mine', auth, async (req,res) => {
  const r=await pool.query(`SELECT o.*,e.title AS event_title,e.starts_at,e.venue,e.city,
    (SELECT json_agg(json_build_object('id',t.id,'code',t.code,'attendee_name',t.attendee_name,'status',t.status,'qr_data',t.qr_data,'ticket_name',tt.name))
     FROM tickets t JOIN ticket_types tt ON tt.id=t.ticket_type_id WHERE t.order_id=o.id) AS tickets
    FROM orders o JOIN events e ON e.id=o.event_id WHERE o.buyer_id=$1 ORDER BY o.created_at DESC`,[req.user.id]);
  res.json(r.rows);
});
app.post('/api/checkout', auth, async (req,res) => {
  const {ticket_type_id,quantity,attendee_name}=req.body;
  const qty=Number(quantity);
  if(!Number.isInteger(qty)||qty<1||qty>10) return res.status(400).json({error:'Quantidade deve ser de 1 a 10.'});
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const tr=await client.query(`SELECT tt.*,e.id AS event_id,e.title FROM ticket_types tt JOIN events e ON e.id=tt.event_id
      WHERE tt.id=$1 AND tt.active=true AND e.status='published' FOR UPDATE OF tt`,[ticket_type_id]);
    if(!tr.rowCount) throw new Error('Tipo de ingresso indisponível.');
    const t=tr.rows[0];
    if(t.quantity_total-t.quantity_sold<qty) throw new Error('Não há ingressos suficientes disponíveis.');
    const total=Number(t.price)*qty;
    const user=await client.query('SELECT name,email FROM users WHERE id=$1',[req.user.id]);
    const buyer=user.rows[0];
    const order=await client.query(`INSERT INTO orders(buyer_id,event_id,buyer_name,buyer_email,total,status,payment_method,payment_reference)
      VALUES($1,$2,$3,$4,$5,'pending','demo',$6) RETURNING *`,[req.user.id,t.event_id,buyer.name,buyer.email,total,'DEMO-'+crypto.randomBytes(5).toString('hex').toUpperCase()]);
    await client.query('UPDATE ticket_types SET quantity_sold=quantity_sold+$1 WHERE id=$2',[qty,t.id]);
    const tickets=[];
    for(let i=0;i<qty;i++){
      const code=crypto.randomBytes(16).toString('hex').toUpperCase();
      const ins=await client.query(`INSERT INTO tickets(order_id,ticket_type_id,event_id,attendee_name,attendee_email,code)
        VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[order.rows[0].id,t.id,t.event_id,attendee_name||buyer.name,buyer.email,code]);
      const qr=await QRCode.toDataURL(code);
      await client.query('UPDATE tickets SET qr_data=$1 WHERE id=$2',[qr,ins.rows[0].id]);
      tickets.push({...ins.rows[0],qr_data:qr,ticket_name:t.name});
    }
    await client.query('COMMIT');
    res.status(201).json({order:order.rows[0],tickets,message:'Pedido criado. Confirme o pagamento demonstrativo para liberar os ingressos.'});
  } catch(e) { await client.query('ROLLBACK'); res.status(400).json({error:e.message}); }
  finally { client.release(); }
});
app.post('/api/orders/:id/pay-demo', auth, async (req,res) => {
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const o=await client.query("UPDATE orders SET status='paid' WHERE id=$1 AND buyer_id=$2 AND status='pending' RETURNING *",[req.params.id,req.user.id]);
    if(!o.rowCount) throw new Error('Pedido não encontrado ou já processado.');
    await client.query('COMMIT');
    res.json({message:'Pagamento de demonstração confirmado. Seus ingressos estão liberados.'});
  } catch(e){await client.query('ROLLBACK');res.status(400).json({error:e.message});}
  finally{client.release();}
});
app.get('/api/checkin/:code', auth, roles('admin','organizer'), async (req,res) => {
  const r=await pool.query(`SELECT t.id,t.code,t.status,t.attendee_name,e.title AS event_title,tt.name AS ticket_name
    FROM tickets t JOIN events e ON e.id=t.event_id JOIN ticket_types tt ON tt.id=t.ticket_type_id WHERE t.code=$1`,[req.params.code]);
  if(!r.rowCount) return res.status(404).json({error:'Ingresso não encontrado.'});
  res.json(r.rows[0]);
});
app.post('/api/checkin/:code', auth, roles('admin','organizer'), async (req,res) => {
  const r=await pool.query(`UPDATE tickets SET status='used',checked_in_at=NOW()
    WHERE code=$1 AND status='valid' AND EXISTS(SELECT 1 FROM orders o WHERE o.id=tickets.order_id AND o.status='paid')
    RETURNING id,code,attendee_name`,[req.params.code]);
  if(!r.rowCount) return res.status(400).json({error:'Ingresso inválido, já utilizado ou pagamento não confirmado.'});
  res.json({message:'Entrada validada com sucesso.',ticket:r.rows[0]});
});
app.get('/api/dashboard', auth, roles('admin','organizer'), async (req,res) => {
  const params=[]; let filter='';
  if(req.user.role!=='admin'){params.push(req.user.id);filter='AND e.organizer_id=$1';}
  const r=await pool.query(`SELECT COUNT(DISTINCT e.id)::int AS events,
    COUNT(DISTINCT o.id) FILTER(WHERE o.status='paid')::int AS orders,
    COALESCE(SUM(o.total) FILTER(WHERE o.status='paid'),0) AS revenue,
    COUNT(t.id) FILTER(WHERE t.status='used')::int AS checked_in
    FROM events e LEFT JOIN orders o ON o.event_id=e.id LEFT JOIN tickets t ON t.order_id=o.id WHERE 1=1 ${filter}`,params);
  res.json(r.rows[0]);
});

app.use('/api', (err,req,res,next) => { console.error(err); res.status(500).json({error:'Erro interno do servidor.'}); });
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
pool.query('SELECT 1').then(()=>app.listen(PORT,()=>console.log(`ZappTicket rodando em http://localhost:${PORT}`)))
  .catch(err=>{console.error('Não foi possível conectar ao PostgreSQL:',err.message);process.exit(1);});
