export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type WorkspaceType = "personal" | "work";

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.2";
  };
  public: {
    Tables: {
      workspaces: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          id: string;
          name: string;
          type: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          name: string;
          type: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          name?: string;
          type?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      alarms: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          id: string;
          is_active: boolean;
          last_triggered_at: string | null;
          next_trigger_at: string | null;
          repeat_interval_mins: number;
          retry_count: number;
          rrule: string | null;
          snooze_minutes: number;
          sound_preset: string;
          time_of_day: string;
          timezone: string;
          title: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          is_active?: boolean;
          last_triggered_at?: string | null;
          next_trigger_at?: string | null;
          repeat_interval_mins?: number;
          retry_count?: number;
          rrule?: string | null;
          snooze_minutes?: number;
          sound_preset?: string;
          time_of_day: string;
          timezone?: string;
          title: string;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          is_active?: boolean;
          last_triggered_at?: string | null;
          next_trigger_at?: string | null;
          repeat_interval_mins?: number;
          retry_count?: number;
          rrule?: string | null;
          snooze_minutes?: number;
          sound_preset?: string;
          time_of_day?: string;
          timezone?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "alarms_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      calendar_events: {
        Row: {
          all_day: boolean;
          color: string;
          created_at: string;
          deleted_at: string | null;
          description: string;
          end_at: string | null;
          id: string;
          next_notify_at: string | null;
          notified_at: string | null;
          reminder_offset_mins: number;
          reminder_type: string;
          start_at: string;
          title: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          all_day?: boolean;
          color?: string;
          created_at?: string;
          deleted_at?: string | null;
          description?: string;
          end_at?: string | null;
          id?: string;
          next_notify_at?: string | null;
          notified_at?: string | null;
          reminder_offset_mins?: number;
          reminder_type?: string;
          start_at: string;
          title: string;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          all_day?: boolean;
          color?: string;
          created_at?: string;
          deleted_at?: string | null;
          description?: string;
          end_at?: string | null;
          id?: string;
          next_notify_at?: string | null;
          notified_at?: string | null;
          reminder_offset_mins?: number;
          reminder_type?: string;
          start_at?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calendar_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      meetings: {
        Row: {
          chat: NonNullable<Json>;
          created_at: string;
          deleted_at: string | null;
          duration_ms: number;
          id: string;
          segments: NonNullable<Json>;
          status: string;
          title: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          chat?: NonNullable<Json>;
          created_at?: string;
          deleted_at?: string | null;
          duration_ms?: number;
          id?: string;
          segments?: NonNullable<Json>;
          status?: string;
          title?: string;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          chat?: NonNullable<Json>;
          created_at?: string;
          deleted_at?: string | null;
          duration_ms?: number;
          id?: string;
          segments?: NonNullable<Json>;
          status?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "meetings_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      note_pages: {
        Row: {
          content_json: NonNullable<Json>;
          content_text: string;
          created_at: string;
          deleted_at: string | null;
          id: string;
          note_id: string;
          sort_order: number;
          title: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          content_json?: NonNullable<Json>;
          content_text?: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          note_id: string;
          sort_order?: number;
          title?: string;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          content_json?: NonNullable<Json>;
          content_text?: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          note_id?: string;
          sort_order?: number;
          title?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "note_pages_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "notes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "note_pages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      notes: {
        Row: {
          color: string;
          created_at: string;
          deleted_at: string | null;
          icon: string | null;
          id: string;
          is_pinned: boolean;
          sort_order: number;
          title: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          color?: string;
          created_at?: string;
          deleted_at?: string | null;
          icon?: string | null;
          id?: string;
          is_pinned?: boolean;
          sort_order?: number;
          title?: string;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          deleted_at?: string | null;
          icon?: string | null;
          id?: string;
          is_pinned?: boolean;
          sort_order?: number;
          title?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          date_format: string;
          full_name: string;
          id: string;
          sound_enabled: boolean;
          time_format: string;
          timezone: string;
          updated_at: string;
          vibration_enabled: boolean;
          week_start: number;
          welcome_dismissed: boolean;
        };
        Insert: {
          created_at?: string;
          date_format?: string;
          full_name?: string;
          id: string;
          sound_enabled?: boolean;
          time_format?: string;
          timezone?: string;
          updated_at?: string;
          vibration_enabled?: boolean;
          week_start?: number;
          welcome_dismissed?: boolean;
        };
        Update: {
          created_at?: string;
          date_format?: string;
          full_name?: string;
          id?: string;
          sound_enabled?: boolean;
          time_format?: string;
          timezone?: string;
          updated_at?: string;
          vibration_enabled?: boolean;
          week_start?: number;
          welcome_dismissed?: boolean;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          device_label: string;
          endpoint: string;
          id: string;
          p256dh: string;
          user_id: string;
        };
        Insert: {
          auth: string;
          created_at?: string;
          device_label?: string;
          endpoint: string;
          id?: string;
          p256dh: string;
          user_id: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          device_label?: string;
          endpoint?: string;
          id?: string;
          p256dh?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      todo_groups: {
        Row: {
          color: string;
          created_at: string;
          deleted_at: string | null;
          id: string;
          name: string;
          sort_order: number;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          color?: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          name: string;
          sort_order?: number;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          name?: string;
          sort_order?: number;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "todo_groups_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      todos: {
        Row: {
          completed_at: string | null;
          created_at: string;
          deleted_at: string | null;
          details: string;
          due_at: string | null;
          group_id: string | null;
          has_time: boolean;
          id: string;
          is_completed: boolean;
          next_notify_at: string | null;
          note_page_id: string | null;
          notified_at: string | null;
          priority: number;
          reminder_offset_mins: number;
          reminder_type: string;
          rrule: string | null;
          sort_order: number;
          title: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          completed_at?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          details?: string;
          due_at?: string | null;
          group_id?: string | null;
          has_time?: boolean;
          id?: string;
          is_completed?: boolean;
          next_notify_at?: string | null;
          note_page_id?: string | null;
          notified_at?: string | null;
          priority?: number;
          reminder_offset_mins?: number;
          reminder_type?: string;
          rrule?: string | null;
          sort_order?: number;
          title: string;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          completed_at?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          details?: string;
          due_at?: string | null;
          group_id?: string | null;
          has_time?: boolean;
          id?: string;
          is_completed?: boolean;
          next_notify_at?: string | null;
          note_page_id?: string | null;
          notified_at?: string | null;
          priority?: number;
          reminder_offset_mins?: number;
          reminder_type?: string;
          rrule?: string | null;
          sort_order?: number;
          title?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "todos_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "todo_groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "todos_note_page_id_fkey";
            columns: ["note_page_id"];
            isOneToOne: false;
            referencedRelation: "note_pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "todos_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type TableInsert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type TableUpdate<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];

export type Workspace = Tables<"workspaces">;
export type Profile = Tables<"profiles">;
export type Note = Tables<"notes">;
export type NotePage = Tables<"note_pages">;
export type Todo = Tables<"todos">;
export type TodoGroup = Tables<"todo_groups">;
export type Alarm = Tables<"alarms">;
export type CalendarEvent = Tables<"calendar_events">;
export type MeetingRow = Tables<"meetings">;
export type PushSubscriptionRow = Tables<"push_subscriptions">;

export type DateFormatOption = "MMM D, YYYY" | "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
export type TimeFormatOption = "12h" | "24h";
export type ReminderType = "none" | "push" | "alarm";
export type SoundPreset = "fresh" | "soft" | "pulse" | "chime" | "bell" | "vibrate";
