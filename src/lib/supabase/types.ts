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

export type OrganisationRoleValue =
  | "admin"
  | "method_owner"
  | "consultant"
  | "contributor"
  | "approver"
  | "viewer";

export type OrganisationMembershipStatusValue = "active" | "invited" | "suspended";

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
          organisation_id: string;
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
          // Optional: a BEFORE INSERT trigger (clients_set_organisation_id)
          // fills this in from the inserting owner's own organisation
          // membership whenever it's left unset - see
          // supabase/migrations/20260805000000_*.sql.
          organisation_id?: string;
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
          {
            foreignKeyName: "clients_organisation_id_fkey";
            columns: ["organisation_id"];
            isOneToOne: false;
            referencedRelation: "organisations";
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
      organisations: {
        Row: {
          id: string;
          name: string;
          slug: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["organisations"]["Insert"]>;
        Relationships: [];
      };
      organisation_memberships: {
        Row: {
          id: string;
          organisation_id: string;
          user_id: string;
          role: OrganisationRoleValue;
          status: OrganisationMembershipStatusValue;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organisation_id: string;
          user_id: string;
          role: OrganisationRoleValue;
          status?: OrganisationMembershipStatusValue;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["organisation_memberships"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "organisation_memberships_organisation_id_fkey";
            columns: ["organisation_id"];
            isOneToOne: false;
            referencedRelation: "organisations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organisation_memberships_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_events: {
        Row: {
          id: string;
          organisation_id: string;
          actor_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string;
          correlation_id: string;
          before_data: Json | null;
          after_data: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organisation_id: string;
          actor_id?: string | null;
          action: string;
          entity_type: string;
          entity_id: string;
          correlation_id?: string;
          before_data?: Json | null;
          after_data?: Json | null;
          created_at?: string;
        };
        // audit_events is append-only (no update/delete grant for
        // authenticated - see the migration); Update is still declared here
        // only because the generated-types shape expects one, not because
        // updates are actually possible through normal application roles.
        Update: Partial<Database["public"]["Tables"]["audit_events"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "audit_events_organisation_id_fkey";
            columns: ["organisation_id"];
            isOneToOne: false;
            referencedRelation: "organisations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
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
      rename_client_governed: {
        Args: { p_client_id: string; p_name: string };
        Returns: Database["public"]["Tables"]["clients"]["Row"];
      };
      archive_client_governed: {
        Args: { p_client_id: string; p_correlation_id?: string | null };
        Returns: Database["public"]["Tables"]["clients"]["Row"];
      };
      restore_client_governed: {
        Args: { p_client_id: string; p_correlation_id?: string | null };
        Returns: Database["public"]["Tables"]["clients"]["Row"];
      };
      archive_project_governed: {
        Args: { p_project_id: string; p_correlation_id?: string | null };
        Returns: Database["public"]["Tables"]["projects"]["Row"];
      };
      restore_project_governed: {
        Args: { p_project_id: string; p_correlation_id?: string | null };
        Returns: Database["public"]["Tables"]["projects"]["Row"];
      };
      archive_page_governed: {
        Args: { p_page_id: string; p_correlation_id?: string | null };
        Returns: Database["public"]["Tables"]["sessions"]["Row"];
      };
      restore_page_governed: {
        Args: { p_page_id: string; p_correlation_id?: string | null };
        Returns: Database["public"]["Tables"]["sessions"]["Row"];
      };
    };
  };
};
