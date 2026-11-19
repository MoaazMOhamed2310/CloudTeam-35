-- Starting data: the shared tools. Run once after schema.sql.

INSERT INTO tools (name, category, condition) VALUES
  ('Garden fork',         'Digging',    'good'),
  ('Spade',               'Digging',    'good'),
  ('Garden rake',         'Hand tools', 'good'),
  ('Wheelbarrow',         'Transport',  'fair'),
  ('Pruning shears',      'Cutting',    'good'),
  ('Watering can (10 L)', 'Watering',   'good'),
  ('Hose reel (25 m)',    'Watering',   'fair'),
  ('Hand trowel',         'Hand tools', 'good');
