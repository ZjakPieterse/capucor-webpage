export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      brackets: {
        Row: {
          active: boolean
          basic_price: number
          display_order: number
          id: string
          is_enterprise: boolean
          label: string
          ordinal: number
          premium_price: number
          pro_price: number
          service_slug: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          basic_price: number
          display_order?: number
          id?: string
          is_enterprise?: boolean
          label: string
          ordinal: number
          premium_price: number
          pro_price: number
          service_slug: string
        }
        Update: {
          active?: boolean
          basic_price?: number
          display_order?: number
          id?: string
          is_enterprise?: boolean
          label?: string
          ordinal?: number
          premium_price?: number
          pro_price?: number
          service_slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "brackets_service_slug_fkey"
            columns: ["service_slug"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["slug"]
          },
        ]
      }
      data_requests: {
        Row: {
          confirmed_at: string | null
          consent_language: string
          consent_version: string
          created_at: string
          email: string
          id: string
          ip_address: string | null
          notes: string | null
          processed_at: string | null
          request_type: string
          status: string
          token: string
          token_expires_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          consent_language?: string
          consent_version?: string
          created_at?: string
          email: string
          id?: string
          ip_address?: string | null
          notes?: string | null
          processed_at?: string | null
          request_type: string
          status?: string
          token: string
          token_expires_at: string
          user_agent?: string | null
        }
        Update: {
          confirmed_at?: string | null
          consent_language?: string
          consent_version?: string
          created_at?: string
          email?: string
          id?: string
          ip_address?: string | null
          notes?: string | null
          processed_at?: string | null
          request_type?: string
          status?: string
          token?: string
          token_expires_at?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      email_deliveries: {
        Row: {
          accepted_at: string | null
          attempt_count: number
          created_at: string
          event_type: string
          failed_at: string | null
          id: string
          idempotency_key: string
          last_attempt_at: string | null
          last_error_code: string | null
          last_error_message: string | null
          lease_expires_at: string | null
          lease_token: string | null
          next_attempt_at: string
          provider_id: string | null
          recipient: string
          source_id: string
          source_type: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          attempt_count?: number
          created_at?: string
          event_type: string
          failed_at?: string | null
          id?: string
          idempotency_key: string
          last_attempt_at?: string | null
          last_error_code?: string | null
          last_error_message?: string | null
          lease_expires_at?: string | null
          lease_token?: string | null
          next_attempt_at?: string
          provider_id?: string | null
          recipient: string
          source_id: string
          source_type: string
          status?: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          attempt_count?: number
          created_at?: string
          event_type?: string
          failed_at?: string | null
          id?: string
          idempotency_key?: string
          last_attempt_at?: string | null
          last_error_code?: string | null
          last_error_message?: string | null
          lease_expires_at?: string | null
          lease_token?: string | null
          next_attempt_at?: string
          provider_id?: string | null
          recipient?: string
          source_id?: string
          source_type?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      leads: {
        Row: {
          business: string | null
          config: Json | null
          consent_given: boolean
          consent_language: string
          consent_timestamp: string | null
          consent_version: string
          created_at: string
          email: string
          id: string
          message: string | null
          name: string
          phone: string | null
          source: string
          status: string
        }
        ComputedFields: never
        Insert: {
          business?: string | null
          config?: Json | null
          consent_given?: boolean
          consent_language?: string
          consent_timestamp?: string | null
          consent_version?: string
          created_at?: string
          email: string
          id?: string
          message?: string | null
          name: string
          phone?: string | null
          source: string
          status?: string
        }
        Update: {
          business?: string | null
          config?: Json | null
          consent_given?: boolean
          consent_language?: string
          consent_timestamp?: string | null
          consent_version?: string
          created_at?: string
          email?: string
          id?: string
          message?: string | null
          name?: string
          phone?: string | null
          source?: string
          status?: string
        }
        Relationships: []
      }
      plan_reviews: {
        Row: {
          id: string
          new_proposal_id: string | null
          note: string | null
          outcome: string
          proposal_id: string
          reviewed_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          new_proposal_id?: string | null
          note?: string | null
          outcome: string
          proposal_id: string
          reviewed_at?: string
        }
        Update: {
          id?: string
          new_proposal_id?: string | null
          note?: string | null
          outcome?: string
          proposal_id?: string
          reviewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_reviews_new_proposal_id_fkey"
            columns: ["new_proposal_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_reviews_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_settings: {
        Row: {
          cadence: string
          next_review_on: string | null
          plan_root_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          cadence?: string
          next_review_on?: string | null
          plan_root_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cadence?: string
          next_review_on?: string | null
          plan_root_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_settings_plan_root_id_fkey"
            columns: ["plan_root_id"]
            isOneToOne: true
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      proposal_fulfilment: {
        Row: {
          client_email_accepted_at: string | null
          client_email_attempt_count: number
          client_email_delivery_id: string | null
          client_email_status: string
          completed_at: string | null
          created_at: string
          last_error_code: string | null
          last_error_message: string | null
          last_error_stage: string | null
          lease_expires_at: string | null
          lease_token: string | null
          next_attempt_at: string
          owner_email_accepted_at: string | null
          owner_email_attempt_count: number
          owner_email_delivery_id: string | null
          owner_email_status: string
          pdf_attempt_count: number
          pdf_completed_at: string | null
          pdf_status: string
          proposal_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_email_accepted_at?: string | null
          client_email_attempt_count?: number
          client_email_delivery_id?: string | null
          client_email_status?: string
          completed_at?: string | null
          created_at?: string
          last_error_code?: string | null
          last_error_message?: string | null
          last_error_stage?: string | null
          lease_expires_at?: string | null
          lease_token?: string | null
          next_attempt_at?: string
          owner_email_accepted_at?: string | null
          owner_email_attempt_count?: number
          owner_email_delivery_id?: string | null
          owner_email_status?: string
          pdf_attempt_count?: number
          pdf_completed_at?: string | null
          pdf_status?: string
          proposal_id: string
          updated_at?: string
        }
        Update: {
          client_email_accepted_at?: string | null
          client_email_attempt_count?: number
          client_email_delivery_id?: string | null
          client_email_status?: string
          completed_at?: string | null
          created_at?: string
          last_error_code?: string | null
          last_error_message?: string | null
          last_error_stage?: string | null
          lease_expires_at?: string | null
          lease_token?: string | null
          next_attempt_at?: string
          owner_email_accepted_at?: string | null
          owner_email_attempt_count?: number
          owner_email_delivery_id?: string | null
          owner_email_status?: string
          pdf_attempt_count?: number
          pdf_completed_at?: string | null
          pdf_status?: string
          proposal_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposal_fulfilment_client_email_delivery_id_fkey"
            columns: ["client_email_delivery_id"]
            isOneToOne: false
            referencedRelation: "email_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposal_fulfilment_owner_email_delivery_id_fkey"
            columns: ["owner_email_delivery_id"]
            isOneToOne: false
            referencedRelation: "email_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposal_fulfilment_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: true
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      proposal_ref_counters: {
        Row: {
          last_seq: number
          period: string
        }
        ComputedFields: never
        Insert: {
          last_seq?: number
          period: string
        }
        Update: {
          last_seq?: number
          period?: string
        }
        Relationships: []
      }
      proposals: {
        Row: {
          addons: NonNullable<Json>
          brackets: NonNullable<Json>
          business_name: string
          change_summary: Json | null
          client_legal_name: string | null
          client_registered_address: string | null
          client_registration_number: string | null
          consent_language: string
          consent_version: string
          created_at: string
          discount_pct: number | null
          effective_from: string | null
          email: string
          expires_at: string | null
          first_name: string
          id: string
          ip_address: string | null
          issued_by: string | null
          kind: string
          last_name: string
          lead_id: string | null
          monthly_total_zar: number
          options: Json | null
          payment_provider: string | null
          payment_ref: string | null
          pending_signature_image: string | null
          pending_signature_ip: string | null
          pending_signature_method: string | null
          pending_signature_name: string | null
          personal_note: string | null
          plan_root_id: string | null
          previous_monthly_zar: number | null
          proposal_pdf_drive_id: string | null
          recommended_tier: string | null
          ref_number: string | null
          replaces_legacy_ref: string | null
          sent_at: string
          services: string[]
          sign_confirm_expires_at: string | null
          sign_confirm_token: string | null
          signature_image: string | null
          signature_ip: string | null
          signature_method: string | null
          signature_name: string | null
          signed_at: string | null
          signed_email_sent_at: string | null
          signer_authority_confirmed: boolean
          status: string
          superseded_by_id: string | null
          supersedes_id: string | null
          terms_version: string | null
          tier_slug: string
          token: string
          total_charge_zar: number
          user_agent: string | null
          vat_zar: number
          verified_at: string | null
          verified_by: string | null
          version: number
          viewed_at: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          addons?: NonNullable<Json>
          brackets: NonNullable<Json>
          business_name: string
          change_summary?: Json | null
          client_legal_name?: string | null
          client_registered_address?: string | null
          client_registration_number?: string | null
          consent_language?: string
          consent_version?: string
          created_at?: string
          discount_pct?: number | null
          effective_from?: string | null
          email: string
          expires_at?: string | null
          first_name: string
          id?: string
          ip_address?: string | null
          issued_by?: string | null
          kind?: string
          last_name: string
          lead_id?: string | null
          monthly_total_zar: number
          options?: Json | null
          payment_provider?: string | null
          payment_ref?: string | null
          pending_signature_image?: string | null
          pending_signature_ip?: string | null
          pending_signature_method?: string | null
          pending_signature_name?: string | null
          personal_note?: string | null
          plan_root_id?: string | null
          previous_monthly_zar?: number | null
          proposal_pdf_drive_id?: string | null
          recommended_tier?: string | null
          ref_number?: string | null
          replaces_legacy_ref?: string | null
          sent_at?: string
          services: string[]
          sign_confirm_expires_at?: string | null
          sign_confirm_token?: string | null
          signature_image?: string | null
          signature_ip?: string | null
          signature_method?: string | null
          signature_name?: string | null
          signed_at?: string | null
          signed_email_sent_at?: string | null
          signer_authority_confirmed?: boolean
          status?: string
          superseded_by_id?: string | null
          supersedes_id?: string | null
          terms_version?: string | null
          tier_slug: string
          token: string
          total_charge_zar: number
          user_agent?: string | null
          vat_zar: number
          verified_at?: string | null
          verified_by?: string | null
          version?: number
          viewed_at?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          addons?: NonNullable<Json>
          brackets?: NonNullable<Json>
          business_name?: string
          change_summary?: Json | null
          client_legal_name?: string | null
          client_registered_address?: string | null
          client_registration_number?: string | null
          consent_language?: string
          consent_version?: string
          created_at?: string
          discount_pct?: number | null
          effective_from?: string | null
          email?: string
          expires_at?: string | null
          first_name?: string
          id?: string
          ip_address?: string | null
          issued_by?: string | null
          kind?: string
          last_name?: string
          lead_id?: string | null
          monthly_total_zar?: number
          options?: Json | null
          payment_provider?: string | null
          payment_ref?: string | null
          pending_signature_image?: string | null
          pending_signature_ip?: string | null
          pending_signature_method?: string | null
          pending_signature_name?: string | null
          personal_note?: string | null
          plan_root_id?: string | null
          previous_monthly_zar?: number | null
          proposal_pdf_drive_id?: string | null
          recommended_tier?: string | null
          ref_number?: string | null
          replaces_legacy_ref?: string | null
          sent_at?: string
          services?: string[]
          sign_confirm_expires_at?: string | null
          sign_confirm_token?: string | null
          signature_image?: string | null
          signature_ip?: string | null
          signature_method?: string | null
          signature_name?: string | null
          signed_at?: string | null
          signed_email_sent_at?: string | null
          signer_authority_confirmed?: boolean
          status?: string
          superseded_by_id?: string | null
          supersedes_id?: string | null
          terms_version?: string | null
          tier_slug?: string
          token?: string
          total_charge_zar?: number
          user_agent?: string | null
          vat_zar?: number
          verified_at?: string | null
          verified_by?: string | null
          version?: number
          viewed_at?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "proposals_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_plan_root_id_fkey"
            columns: ["plan_root_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_superseded_by_id_fkey"
            columns: ["superseded_by_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_supersedes_id_fkey"
            columns: ["supersedes_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          active: boolean
          bracket_unit_label: string
          created_at: string
          description: string | null
          display_order: number
          id: string
          name: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          bracket_unit_label: string
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          name: string
          slug: string
        }
        Update: {
          active?: boolean
          bracket_unit_label?: string
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      testimonials: {
        Row: {
          active: boolean
          avatar_url: string | null
          business: string | null
          created_at: string
          display_order: number
          id: string
          name: string
          quote: string
          role: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          avatar_url?: string | null
          business?: string | null
          created_at?: string
          display_order?: number
          id?: string
          name: string
          quote: string
          role?: string | null
        }
        Update: {
          active?: boolean
          avatar_url?: string | null
          business?: string | null
          created_at?: string
          display_order?: number
          id?: string
          name?: string
          quote?: string
          role?: string | null
        }
        Relationships: []
      }
      tiers: {
        Row: {
          active: boolean
          display_order: number
          id: string
          multiplier: number
          name: string
          slug: string
          tagline: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          display_order?: number
          id?: string
          multiplier: number
          name: string
          slug: string
          tagline?: string | null
        }
        Update: {
          active?: boolean
          display_order?: number
          id?: string
          multiplier?: number
          name?: string
          slug?: string
          tagline?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_proposal_fulfilment_stage: {
        Args: {
          p_lease_expires_at: string
          p_lease_token: string
          p_proposal_id: string
        }
        Returns: {
          attempt_count: number
          proposal_id: string
          stage: string
        }[]
      }
      commit_proposal_signature: {
        Args: {
          p_confirm_token: string
          p_proposal_id: string
          p_signed_at: string
        }
        Returns: {
          proposal_id: string
        }[]
      }
      finish_proposal_fulfilment_stage: {
        Args: {
          p_delivery_id?: string
          p_error_code?: string
          p_error_message?: string
          p_finished_at: string
          p_lease_token: string
          p_next_attempt_at?: string
          p_outcome: string
          p_proposal_id: string
          p_stage: string
        }
        Returns: boolean
      }
      next_proposal_ref: { Args: Record<PropertyKey, never>; Returns: string }
      proposal_ref_for: { Args: { p_at: string }; Returns: string }
      sign_proposal: {
        Args: {
          p_addons: Json
          p_client_legal_name: string
          p_signature_image: string
          p_signature_ip: string
          p_signature_method: string
          p_signature_name: string
          p_signed_at: string
          p_terms_version: string
          p_tier_slug: string
          p_token: string
        }
        Returns: {
          outcome: string
          proposal_id: string
        }[]
      }
      sync_proposal_fulfilment_email: {
        Args: { p_delivery_id: string }
        Returns: boolean
      }
      void_proposal: {
        Args: {
          p_proposal_id: string
          p_reason: string
          p_voided_at: string
          p_voided_by: string
        }
        Returns: {
          outcome: string
          proposal_id: string
          reinstated_id: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
