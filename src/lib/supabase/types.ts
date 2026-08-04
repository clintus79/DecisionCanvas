// Hand-written to match supabase/migrations/0001_init.sql and 0002_seed_template.sql.
// Once a real Supabase project is linked, regenerate with:
//   supabase gen types typescript --linked > src/lib/supabase/types.ts
// and diff against this file before overwriting.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type ZoneTagValue = "above" | "lower" | "dupe" | "cut";

export type ExampleContentBlock =
  | { type: "text"; variant: "lg" | "md" | "price" | "sm"; content: string }
  | { type: "line"; width: string }
  | { type: "badge"; content: string }
  | { type: "cross-item"; label: string; included: boolean }
  | { type: "checkbox-row"; label: string }
  | { type: "ship-meta-row"; label: string; value: string }
  | { type: "radio-row"; label: string }
  | { type: "editorial" };

export type DecisionOption = {
  value: string;
  label: string;
  color_token: "above" | "lower" | "dupe" | "cut";
  is_cut_equivalent: boolean;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          name: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          email: string;
          name?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
      clients: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          logo_url: string | null;
          sort_order: number;
          archived_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name: string;
          logo_url?: string | null;
          sort_order?: number;
          archived_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["clients"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "clients_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      projects: {
        Row: {
          id: string;
          owner_id: string;
          client_id: string;
          title: string;
          default_variation_names: string[];
          sort_order: number;
          archived_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          client_id: string;
          title: string;
          default_variation_names?: string[];
          sort_order?: number;
          archived_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["projects"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "projects_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
        ];
      };
      sessions: {
        Row: {
          id: string;
          project_id: string | null;
          owner_id: string;
          title: string;
          is_template: boolean;
          above_fold_cap: number;
          sharing_enabled: boolean;
          share_token: string;
          sort_order: number;
          archived_at: string | null;
          version: string;
          parent_session_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id?: string | null;
          owner_id: string;
          title: string;
          is_template?: boolean;
          above_fold_cap?: number;
          sharing_enabled?: boolean;
          share_token?: string;
          sort_order?: number;
          archived_at?: string | null;
          version?: string;
          parent_session_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["sessions"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "sessions_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessions_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessions_parent_session_id_fkey";
            columns: ["parent_session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      variations: {
        Row: {
          id: string;
          session_id: string;
          name: string;
          sort_order: number;
        };
        Insert: {
          id?: string;
          session_id: string;
          name: string;
          sort_order?: number;
        };
        Update: Partial<Database["public"]["Tables"]["variations"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "variations_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      zones: {
        Row: {
          id: string;
          session_id: string;
          key: string;
          title: string;
          description: string;
          zone_type: "builtin" | "custom";
          sort_order: number;
          template_sort_order: number;
          is_core: boolean;
          allowed_tags: ZoneTagValue[];
          example_content: ExampleContentBlock[];
          created_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          key: string;
          title: string;
          description?: string;
          zone_type?: "builtin" | "custom";
          sort_order?: number;
          template_sort_order?: number;
          is_core?: boolean;
          allowed_tags?: ZoneTagValue[];
          example_content?: ExampleContentBlock[];
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["zones"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "zones_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      zone_variation_scope: {
        Row: { zone_id: string; variation_id: string };
        Insert: { zone_id: string; variation_id: string };
        Update: Partial<
          Database["public"]["Tables"]["zone_variation_scope"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "zone_variation_scope_zone_id_fkey";
            columns: ["zone_id"];
            isOneToOne: false;
            referencedRelation: "zones";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "zone_variation_scope_variation_id_fkey";
            columns: ["variation_id"];
            isOneToOne: false;
            referencedRelation: "variations";
            referencedColumns: ["id"];
          },
        ];
      };
      zone_tags: {
        Row: {
          zone_id: string;
          tag: ZoneTagValue | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          zone_id: string;
          tag?: ZoneTagValue | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["zone_tags"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "zone_tags_zone_id_fkey";
            columns: ["zone_id"];
            isOneToOne: true;
            referencedRelation: "zones";
            referencedColumns: ["id"];
          },
        ];
      };
      decisions: {
        Row: {
          id: string;
          session_id: string;
          key: string;
          label: string;
          parent_zone_key: string | null;
          options: DecisionOption[];
          value: string | null;
          sort_order: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: string;
          session_id: string;
          key: string;
          label: string;
          parent_zone_key?: string | null;
          options?: DecisionOption[];
          value?: string | null;
          sort_order?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["decisions"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "decisions_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      zone_comments: {
        Row: {
          id: string;
          zone_id: string;
          author_id: string | null;
          body: string;
          resolved: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          zone_id: string;
          author_id?: string | null;
          body: string;
          resolved?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["zone_comments"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "zone_comments_zone_id_fkey";
            columns: ["zone_id"];
            isOneToOne: false;
            referencedRelation: "zones";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "zone_comments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      session_viewer_grants: {
        Row: { session_id: string; viewer_id: string; granted_at: string };
        Insert: {
          session_id: string;
          viewer_id: string;
          granted_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["session_viewer_grants"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "session_viewer_grants_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      redeem_share_token: {
        Args: { p_token: string };
        Returns: string;
      };
    };
  };
};
