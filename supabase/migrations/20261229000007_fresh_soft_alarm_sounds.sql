-- Add 'fresh' and 'soft' alarm sound presets and set 'fresh' as the default
alter table public.alarms
  drop constraint if exists alarms_sound_preset_check;

alter table public.alarms
  add constraint alarms_sound_preset_check
    check (sound_preset in ('fresh', 'soft', 'pulse', 'chime', 'bell', 'vibrate'));

alter table public.alarms
  alter column sound_preset set default 'fresh';
