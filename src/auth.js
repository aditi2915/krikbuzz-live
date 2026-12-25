import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

export const fail = (status, message) => Object.assign(new Error(message), { status });
const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

export function createAuth(db, secret) {
  const session = (user) => ({
    token: jwt.sign(publicUser(user), secret, { expiresIn: '7d' }),
    user: publicUser(user),
  });

  return {
    async signup({ email, password, name } = {}) {
      if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email) || email.length > 200) throw fail(400, 'A valid email is required');
      if (typeof password !== 'string' || password.length < 6 || password.length > 72) throw fail(400, 'Password must be 6 to 72 characters');
      if (typeof name !== 'string' || !name.trim() || name.length > 50) throw fail(400, 'Name is required (up to 50 characters)');
      // The role is never read from the request: everyone who signs up is a fan.
      const [user] = await db.query(
        'INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING *',
        [email.toLowerCase(), name.trim(), await bcrypt.hash(password, 10)]);
      if (!user) throw fail(409, 'That email is already registered');
      return session(user);
    },
    async login({ email, password } = {}) {
      const [user] = await db.query('SELECT * FROM users WHERE email=$1', [String(email ?? '').toLowerCase()]);
      if (!user || !(await bcrypt.compare(String(password ?? ''), user.password_hash))) throw fail(401, 'Wrong email or password');
      return session(user);
    },
    async seedAdmin(email, password) {
      if (!email || !password) return;
      await db.query(`INSERT INTO users (email, name, password_hash, role) VALUES ($1,'Admin',$2,'admin')
        ON CONFLICT (email) DO UPDATE SET role='admin', password_hash=EXCLUDED.password_hash`, [email, await bcrypt.hash(password, 10)]);
    },
    require: (role) => (req, _res, next) => {
      const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
      try { req.user = jwt.verify(token, secret, { algorithms: ['HS256'] }); } catch { return next(fail(401, 'Log in required')); }
      if (role && req.user.role !== role) return next(fail(403, 'Not allowed'));
      next();
    },
  };
}
