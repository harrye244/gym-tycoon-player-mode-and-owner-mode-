/*
  # Create potion_cooldowns table for server-side cooldown tracking

  1. New Tables
    - `potion_cooldowns`
      - `id` (uuid, primary key)
      - `user_id` (text, not null) - Firebase UID of the player
      - `potion_id` (text, not null) - Identifier of the potion (e.g. "income-boost")
      - `mode` (text, not null) - Either "owner" or "player"
      - `used_at` (timestamptz, not null) - Server timestamp when potion was used
      - `cooldown_ms` (integer, not null) - Cooldown duration in milliseconds

  2. Security
    - Enable RLS on `potion_cooldowns` table
    - Users can only read/write their own cooldowns
    - Unique constraint on (user_id, potion_id, mode) so only the latest usage is stored

  3. Indexes
    - Index on user_id for fast lookups
*/

CREATE TABLE IF NOT EXISTS potion_cooldowns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  potion_id text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('owner', 'player')),
  used_at timestamptz NOT NULL DEFAULT now(),
  cooldown_ms integer NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_potion_cooldowns_user_potion_mode
  ON potion_cooldowns (user_id, potion_id, mode);

CREATE INDEX IF NOT EXISTS idx_potion_cooldowns_user_id
  ON potion_cooldowns (user_id);

ALTER TABLE potion_cooldowns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own cooldowns"
  ON potion_cooldowns FOR SELECT
  TO authenticated
  USING (auth.uid()::text = user_id);

CREATE POLICY "Users can insert own cooldowns"
  ON potion_cooldowns FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid()::text = user_id);

CREATE POLICY "Users can update own cooldowns"
  ON potion_cooldowns FOR UPDATE
  TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);
