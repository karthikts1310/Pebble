-- Set Modern Reminder ('pulse') as the default sound preset for alarms
alter table public.alarms
  alter column sound_preset set default 'pulse';
