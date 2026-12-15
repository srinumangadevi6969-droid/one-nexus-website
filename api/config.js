// GET /api/config — public Supabase URL + anon key for the admin login page (both are safe to expose; RLS protects the data).
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ url: process.env.SUPABASE_URL || '', anonKey: process.env.SUPABASE_ANON_KEY || '' });
};
