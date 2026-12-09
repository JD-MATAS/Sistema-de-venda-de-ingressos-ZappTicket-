require('dotenv').config();
const readline = require('readline');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise(resolve => rl.question(q, resolve));
(async () => {
  try {
    const name = await ask('Nome do administrador: ');
    const email = (await ask('E-mail: ')).trim().toLowerCase();
    const password = await ask('Senha (mínimo 8 caracteres): ');
    if (!name.trim() || !email.includes('@') || password.length < 8) throw new Error('Informe nome, e-mail válido e senha com pelo menos 8 caracteres.');
    const hash = await bcrypt.hash(password, 12);
    await pool.query(
      `INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'admin')
       ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name,password_hash=EXCLUDED.password_hash,role='admin'`,
      [name.trim(), email, hash]
    );
    console.log('Administrador criado/atualizado com sucesso.');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
  finally { rl.close(); await pool.end(); }
})();
