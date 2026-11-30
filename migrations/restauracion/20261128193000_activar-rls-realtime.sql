-- Las políticas restauradas solo se evalúan con RLS habilitada.
-- Los canales de personal/cliente permanecen privados y el catálogo es público.
ALTER TABLE realtime.channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
NOTIFY pgrst, 'reload schema';
