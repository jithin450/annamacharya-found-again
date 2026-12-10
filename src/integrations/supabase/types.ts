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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      campus_locations: {
        Row: {
          building: string | null
          created_at: string
          details: string | null
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          building?: string | null
          created_at?: string
          details?: string | null
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          building?: string | null
          created_at?: string
          details?: string | null
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      lost_found_reports: {
        Row: {
          analysis_confidence: number | null
          brand: string | null
          category: string
          created_at: string
          damages: string[]
          description: string
          distinctive_features: string[]
          finder_private_details: string | null
          id: string
          image_quality: string | null
          location_text: string
          material: string | null
          model: string | null
          object_type: string
          occurred_at: string | null
          primary_color: string | null
          recovery_status: string
          reference: string
          report_type: string
          reporter_email: string | null
          reporter_phone: string | null
          secondary_colors: string[]
          status: string
          stickers: string[]
          texture: string | null
          token_hash: string
          updated_at: string
          verification_status: string
          visible_markings: string[]
          visible_text: string[]
          visual_fingerprint: Json | null
        }
        ComputedFields: never
        Insert: {
          analysis_confidence?: number | null
          brand?: string | null
          category: string
          created_at?: string
          damages?: string[]
          description: string
          distinctive_features?: string[]
          finder_private_details?: string | null
          id?: string
          image_quality?: string | null
          location_text: string
          material?: string | null
          model?: string | null
          object_type: string
          occurred_at?: string | null
          primary_color?: string | null
          recovery_status?: string
          reference: string
          report_type: string
          reporter_email?: string | null
          reporter_phone?: string | null
          secondary_colors?: string[]
          status?: string
          stickers?: string[]
          texture?: string | null
          token_hash: string
          updated_at?: string
          verification_status?: string
          visible_markings?: string[]
          visible_text?: string[]
          visual_fingerprint?: Json | null
        }
        Update: {
          analysis_confidence?: number | null
          brand?: string | null
          category?: string
          created_at?: string
          damages?: string[]
          description?: string
          distinctive_features?: string[]
          finder_private_details?: string | null
          id?: string
          image_quality?: string | null
          location_text?: string
          material?: string | null
          model?: string | null
          object_type?: string
          occurred_at?: string | null
          primary_color?: string | null
          recovery_status?: string
          reference?: string
          report_type?: string
          reporter_email?: string | null
          reporter_phone?: string | null
          secondary_colors?: string[]
          status?: string
          stickers?: string[]
          texture?: string | null
          token_hash?: string
          updated_at?: string
          verification_status?: string
          visible_markings?: string[]
          visible_text?: string[]
          visual_fingerprint?: Json | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      report_events: {
        Row: {
          actor_role: string
          created_at: string
          event_details: NonNullable<Json>
          event_type: string
          id: string
          report_id: string
        }
        ComputedFields: never
        Insert: {
          actor_role?: string
          created_at?: string
          event_details?: NonNullable<Json>
          event_type: string
          id?: string
          report_id: string
        }
        Update: {
          actor_role?: string
          created_at?: string
          event_details?: NonNullable<Json>
          event_type?: string
          id?: string
          report_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_events_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "lost_found_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      report_images: {
        Row: {
          analysis_error: string | null
          analysis_status: string
          byte_size: number
          content_type: string
          created_at: string
          id: string
          object_path: string
          per_image_analysis: Json | null
          report_id: string
          view_label: string
        }
        ComputedFields: never
        Insert: {
          analysis_error?: string | null
          analysis_status?: string
          byte_size: number
          content_type: string
          created_at?: string
          id?: string
          object_path: string
          per_image_analysis?: Json | null
          report_id: string
          view_label: string
        }
        Update: {
          analysis_error?: string | null
          analysis_status?: string
          byte_size?: number
          content_type?: string
          created_at?: string
          id?: string
          object_path?: string
          per_image_analysis?: Json | null
          report_id?: string
          view_label?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_images_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "lost_found_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      report_matches: {
        Row: {
          category_score: number | null
          contradictory_characteristics: string[]
          created_at: string
          description_score: number | null
          distinctive_feature_score: number | null
          explanation: string
          found_party_confirmed_at: string | null
          found_report_id: string
          handover_scheduled_at: string | null
          id: string
          location_score: number | null
          lost_party_confirmed_at: string | null
          lost_report_id: string
          matching_characteristics: string[]
          missing_evidence: string[]
          overall_score: number | null
          review_status: string
          timestamp_score: number | null
          updated_at: string
          visual_score: number | null
        }
        ComputedFields: never
        Insert: {
          category_score?: number | null
          contradictory_characteristics?: string[]
          created_at?: string
          description_score?: number | null
          distinctive_feature_score?: number | null
          explanation?: string
          found_party_confirmed_at?: string | null
          found_report_id: string
          handover_scheduled_at?: string | null
          id?: string
          location_score?: number | null
          lost_party_confirmed_at?: string | null
          lost_report_id: string
          matching_characteristics?: string[]
          missing_evidence?: string[]
          overall_score?: number | null
          review_status?: string
          timestamp_score?: number | null
          updated_at?: string
          visual_score?: number | null
        }
        Update: {
          category_score?: number | null
          contradictory_characteristics?: string[]
          created_at?: string
          description_score?: number | null
          distinctive_feature_score?: number | null
          explanation?: string
          found_party_confirmed_at?: string | null
          found_report_id?: string
          handover_scheduled_at?: string | null
          id?: string
          location_score?: number | null
          lost_party_confirmed_at?: string | null
          lost_report_id?: string
          matching_characteristics?: string[]
          missing_evidence?: string[]
          overall_score?: number | null
          review_status?: string
          timestamp_score?: number | null
          updated_at?: string
          visual_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "report_matches_found_report_id_fkey"
            columns: ["found_report_id"]
            isOneToOne: false
            referencedRelation: "lost_found_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_matches_lost_report_id_fkey"
            columns: ["lost_report_id"]
            isOneToOne: false
            referencedRelation: "lost_found_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      report_request_limits: {
        Row: {
          bucket_key: string
          request_count: number
          updated_at: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket_key: string
          request_count?: number
          updated_at?: string
          window_start: string
        }
        Update: {
          bucket_key?: string
          request_count?: number
          updated_at?: string
          window_start?: string
        }
        Relationships: []
      }
      report_verifications: {
        Row: {
          assessment: Json | null
          claimant_report_id: string
          created_at: string
          expected_answers: NonNullable<Json>
          id: string
          match_id: string
          questions: NonNullable<Json>
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submitted_answers: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessment?: Json | null
          claimant_report_id: string
          created_at?: string
          expected_answers?: NonNullable<Json>
          id?: string
          match_id: string
          questions?: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_answers?: Json | null
          updated_at?: string
        }
        Update: {
          assessment?: Json | null
          claimant_report_id?: string
          created_at?: string
          expected_answers?: NonNullable<Json>
          id?: string
          match_id?: string
          questions?: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_answers?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_verifications_claimant_report_id_fkey"
            columns: ["claimant_report_id"]
            isOneToOne: false
            referencedRelation: "lost_found_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_verifications_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "report_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      consume_report_request_limit: {
        Args: {
          p_bucket_key: string
          p_max_requests: number
          p_window_start: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "coordinator"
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
    Enums: {
      app_role: ["admin", "coordinator"],
    },
  },
} as const
