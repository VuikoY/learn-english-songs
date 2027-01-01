
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "youtube_error_reports": {
              Row: { video_id: string; user_id: string; last_report_at: string }
              Insert: { video_id: string; user_id: string; last_report_at?: string }
              Update: { video_id?: string; user_id?: string; last_report_at?: string }
              Relationships: []
            }
            "youtube_video_error_stats": {
              Row: { video_id: string; error_count: number; last_error_code: number | null; last_error_at: string }
              Insert: { video_id: string; error_count?: number; last_error_code?: number | null; last_error_at?: string }
              Update: { video_id?: string; error_count?: number; last_error_code?: number | null; last_error_at?: string }
              Relationships: []
            }
            "courses": {
              Row: { id: string; slug: string; title: string; description: string; language_pair: string; author_id: string; is_published: boolean; required_review_rounds: number; created_at: string; updated_at: string }
              Insert: { id?: string; slug: string; title: string; description?: string; language_pair: string; author_id: string; is_published?: boolean; required_review_rounds?: number; created_at?: string; updated_at?: string }
              Update: { id?: string; slug?: string; title?: string; description?: string; language_pair?: string; author_id?: string; is_published?: boolean; required_review_rounds?: number; created_at?: string; updated_at?: string }
              Relationships: []
            }
            "course_units": {
              Row: { id: string; course_id: string; title: string; order: number; created_at: string }
              Insert: { id?: string; course_id: string; title?: string; order: number; created_at?: string }
              Update: { id?: string; course_id?: string; title?: string; order?: number; created_at?: string }
              Relationships: [{ foreignKeyName: "course_units_course_id_fkey"; columns: ["course_id"]; isOneToOne: false; referencedRelation: "courses"; referencedColumns: ["id"] }]
            }
            "course_lessons": {
              Row: { id: string; unit_id: string; collection_id: string; order: number; custom_title: string | null; created_at: string }
              Insert: { id?: string; unit_id: string; collection_id: string; order: number; custom_title?: string | null; created_at?: string }
              Update: { id?: string; unit_id?: string; collection_id?: string; order?: number; custom_title?: string | null; created_at?: string }
              Relationships: [
                { foreignKeyName: "course_lessons_unit_id_fkey"; columns: ["unit_id"]; isOneToOne: false; referencedRelation: "course_units"; referencedColumns: ["id"] },
                { foreignKeyName: "course_lessons_collection_id_fkey"; columns: ["collection_id"]; isOneToOne: false; referencedRelation: "word_collections"; referencedColumns: ["id"] }
              ]
            }
            "user_course_progress": {
              Row: { user_id: string; course_id: string; completed_review_rounds: number; is_completed: boolean; last_mix_completed_at: string | null; mix_position: number; mix_phrase_ids: unknown; mix_phrase_memory: unknown; mix_results: unknown; mix_started_at: string | null; updated_at: string }
              Insert: { user_id: string; course_id: string; completed_review_rounds?: number; is_completed?: boolean; last_mix_completed_at?: string | null; mix_position?: number; mix_phrase_ids?: unknown; mix_phrase_memory?: unknown; mix_results?: unknown; mix_started_at?: string | null; updated_at?: string }
              Update: { user_id?: string; course_id?: string; completed_review_rounds?: number; is_completed?: boolean; last_mix_completed_at?: string | null; mix_position?: number; mix_phrase_ids?: unknown; mix_phrase_memory?: unknown; mix_results?: unknown; mix_started_at?: string | null; updated_at?: string }
              Relationships: [{ foreignKeyName: "user_course_progress_course_id_fkey"; columns: ["course_id"]; isOneToOne: false; referencedRelation: "courses"; referencedColumns: ["id"] }]
            }
            "word_collections": {
              Row: { id: string; user_id: string; title: string; source_language: string; is_public: boolean; items_jsonb: Json; created_at: string }
              Insert: { id?: string; user_id: string; title: string; source_language?: string; is_public?: boolean; items_jsonb?: Json; created_at?: string }
              Update: { id?: string; user_id?: string; title?: string; source_language?: string; is_public?: boolean; items_jsonb?: Json; created_at?: string }
              Relationships: []
            }
            "user_favorite_collections": {
              Row: { user_id: string; collection_id: string; created_at: string }
              Insert: { user_id: string; collection_id: string; created_at?: string }
              Update: { user_id?: string; collection_id?: string; created_at?: string }
              Relationships: [
                { foreignKeyName: "user_favorite_collections_collection_id_fkey"; columns: ["collection_id"]; isOneToOne: false; referencedRelation: "word_collections"; referencedColumns: ["id"] }
              ]
            }
            "line_explanations": {
                  Row: {
                    "context": string,"created_at": string,"explanation_json": NonNullable<Json>,"id": string,"line_index": number | null,"line_text": string,"song_id": string | null,"source_language": string,"target_language": string
                  }
                  ComputedFields: never
                  Insert: {
                    "context"?: string,"created_at"?: string,"explanation_json": NonNullable<Json>,"id"?: string,"line_index"?: number | null,"line_text": string,"song_id"?: string | null,"source_language": string,"target_language": string
                  }
                  Update: {
                    "context"?: string,"created_at"?: string,"explanation_json"?: NonNullable<Json>,"id"?: string,"line_index"?: number | null,"line_text"?: string,"song_id"?: string | null,"source_language"?: string,"target_language"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "line_explanations_song_id_fkey"
      columns: ["song_id"]
isOneToOne: false
      referencedRelation: "songs"
      referencedColumns: ["id"]
    }
                  ]
                },"songs": {
                  Row: {
                    "artist": string | null,"content_type": string,"created_at": string,"created_by": string | null,"difficulty": string,"genre": string,"id": string,"is_public": boolean,"language": string,"raw_title": string | null,"thumbnail_url": string | null,"title": string,"youtube_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "artist"?: string | null,"content_type"?: string,"created_at"?: string,"created_by"?: string | null,"difficulty"?: string,"genre"?: string,"id"?: string,"is_public"?: boolean,"language"?: string,"raw_title"?: string | null,"thumbnail_url"?: string | null,"title": string,"youtube_id": string
                  }
                  Update: {
                    "artist"?: string | null,"content_type"?: string,"created_at"?: string,"created_by"?: string | null,"difficulty"?: string,"genre"?: string,"id"?: string,"is_public"?: boolean,"language"?: string,"raw_title"?: string | null,"thumbnail_url"?: string | null,"title"?: string,"youtube_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"transcripts": {
                  Row: {
                    "broken_at": string | null,"created_at": string,"id": string,"is_verified": boolean,"language": string | null,"lines_json": NonNullable<Json>,"song_id": string | null,"submitted_by": string | null,"updated_at": string,"verified": boolean,"video_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "broken_at"?: string | null,"created_at"?: string,"id"?: string,"is_verified"?: boolean,"language"?: string | null,"lines_json": NonNullable<Json>,"song_id"?: string | null,"submitted_by"?: string | null,"updated_at"?: string,"verified"?: boolean,"video_id"?: string | null
                  }
                  Update: {
                    "broken_at"?: string | null,"created_at"?: string,"id"?: string,"is_verified"?: boolean,"language"?: string | null,"lines_json"?: NonNullable<Json>,"song_id"?: string | null,"submitted_by"?: string | null,"updated_at"?: string,"verified"?: boolean,"video_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "transcripts_song_id_fkey"
      columns: ["song_id"]
isOneToOne: false
      referencedRelation: "songs"
      referencedColumns: ["id"]
    }
                  ]
                },"user_favorites": {
                  Row: {
                    "created_at": string,"song_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"song_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"song_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_favorites_song_id_fkey"
      columns: ["song_id"]
isOneToOne: false
      referencedRelation: "songs"
      referencedColumns: ["id"]
    }
                  ]
                },"user_media_progress": {
                  Row: {
                    "accuracy": number,"completed_at": string | null,"difficulty": string,"id": string,"is_completed": boolean,"media_id": string,"mistakes_count": number,"total_words": number,"user_id": string,"words_completed": number
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy": number,"completed_at"?: string | null,"difficulty": string,"id"?: string,"is_completed"?: boolean,"media_id": string,"mistakes_count": number,"total_words": number,"user_id": string,"words_completed": number
                  }
                  Update: {
                    "accuracy"?: number,"completed_at"?: string | null,"difficulty"?: string,"id"?: string,"is_completed"?: boolean,"media_id"?: string,"mistakes_count"?: number,"total_words"?: number,"user_id"?: string,"words_completed"?: number
                  }
                  Relationships: [
                    {
                      foreignKeyName: "user_media_progress_media_id_fkey"
                      columns: ["media_id"]
                      isOneToOne: false
                      referencedRelation: "songs"
                      referencedColumns: ["id"]
                    }
                  ]
                },"user_collection_progress": {
                  Row: { "accuracy": number,"completed_at": string | null,"collection_id": string,"difficulty": string,"id": string,"is_completed": boolean,"mistakes_count": number,"total_words": number,"user_id": string,"words_completed": number }
                  Insert: { "accuracy": number,"completed_at"?: string | null,"collection_id": string,"difficulty": string,"id"?: string,"is_completed"?: boolean,"mistakes_count": number,"total_words": number,"user_id": string,"words_completed": number }
                  Update: { "accuracy"?: number,"completed_at"?: string | null,"collection_id"?: string,"difficulty"?: string,"id"?: string,"is_completed"?: boolean,"mistakes_count"?: number,"total_words"?: number,"user_id"?: string,"words_completed"?: number }
                  Relationships: [{ foreignKeyName: "user_collection_progress_collection_id_fkey"; columns: ["collection_id"]; isOneToOne: false; referencedRelation: "word_collections"; referencedColumns: ["id"] }]
                },"user_collection_completion": {
                  Row: { user_id: string; collection_id: string; is_completed: boolean; updated_at: string }
                  Insert: { user_id: string; collection_id: string; is_completed?: boolean; updated_at?: string }
                  Update: { user_id?: string; collection_id?: string; is_completed?: boolean; updated_at?: string }
                  Relationships: [{ foreignKeyName: "user_collection_completion_collection_id_fkey"; columns: ["collection_id"]; isOneToOne: false; referencedRelation: "word_collections"; referencedColumns: ["id"] }]
                },"user_phrase_mix_records": {
                  Row: { "all_time_best": number,"daily_best": number,"daily_date": string,"updated_at": string,"user_id": string }
                  Insert: { "all_time_best"?: number,"daily_best"?: number,"daily_date"?: string,"updated_at"?: string,"user_id": string }
                  Update: { "all_time_best"?: number,"daily_best"?: number,"daily_date"?: string,"updated_at"?: string,"user_id"?: string }
                  Relationships: []
                },
                "user_phrase_mix_sprint_records": {
                  Row: { user_id: string; target_words: number; best_time_seconds: number; best_accuracy: number; updated_at: string }
                  Insert: { user_id: string; target_words: number; best_time_seconds?: number; best_accuracy?: number; updated_at?: string }
                  Update: { user_id?: string; target_words?: number; best_time_seconds?: number; best_accuracy?: number; updated_at?: string }
                  Relationships: []
                },"user_learning_activity": {
                  Row: { user_id: string; session_id: string; source: string; words_covered: number; occurred_at: string | null }
                  Insert: { user_id: string; session_id: string; source: string; words_covered: number; occurred_at?: string | null }
                  Update: { user_id?: string; session_id?: string; source?: string; words_covered?: number; occurred_at?: string | null }
                  Relationships: []
                },"user_daily_stats": {
                  Row: { user_id: string; date: string; words_count: number }
                  Insert: { user_id: string; date: string; words_count?: number }
                  Update: { user_id?: string; date?: string; words_count?: number }
                  Relationships: []
                },"user_settings": {
                  Row: {
                    "settings_json": NonNullable<Json>,"learning_plan": NonNullable<Json>,"resolved_mistakes_count": number,"resolved_unknown_words_count": number,"source_language": string,"target_language": string,"ui_language": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "settings_json"?: NonNullable<Json>,"learning_plan"?: NonNullable<Json>,"resolved_mistakes_count"?: number,"resolved_unknown_words_count"?: number,"source_language"?: string,"target_language"?: string,"ui_language"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "settings_json"?: NonNullable<Json>,"learning_plan"?: NonNullable<Json>,"resolved_mistakes_count"?: number,"resolved_unknown_words_count"?: number,"source_language"?: string,"target_language"?: string,"ui_language"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_unknown_words": {
                  Row: { correct_streak: number; created_at: string; id: string; line_id: string; next_review_at: string; updated_at: string; user_id: string; video_id: string; words: string[] }
                  Insert: { correct_streak?: number; created_at?: string; id?: string; line_id: string; next_review_at?: string; updated_at?: string; user_id: string; video_id: string; words: string[] }
                  Update: { correct_streak?: number; created_at?: string; id?: string; line_id?: string; next_review_at?: string; updated_at?: string; user_id?: string; video_id?: string; words?: string[] }
                  Relationships: []
                },"user_mistakes": {
                  Row: { correct_streak: number; created_at: string; id: string; line_id: string; next_review_at: string; updated_at: string; user_id: string; video_id: string }
                  Insert: { correct_streak?: number; created_at?: string; id?: string; line_id: string; next_review_at?: string; updated_at?: string; user_id: string; video_id: string }
                  Update: { correct_streak?: number; created_at?: string; id?: string; line_id?: string; next_review_at?: string; updated_at?: string; user_id?: string; video_id?: string }
                  Relationships: []
                },"vocabulary": {
                  Row: {
                    "context_sentence": string,"created_at": string,"grammar": string,"id": string,"original_text": string,"slang": string,"song_title": string | null,"source_language": string,"target_language": string,"translation": string,"user_id": string,"word": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "context_sentence"?: string,"created_at"?: string,"grammar": string,"id": string,"original_text": string,"slang"?: string,"song_title"?: string | null,"source_language": string,"target_language": string,"translation": string,"user_id": string,"word"?: never
                  }
                  Update: {
                    "context_sentence"?: string,"created_at"?: string,"grammar"?: string,"id"?: string,"original_text"?: string,"slang"?: string,"song_title"?: string | null,"source_language"?: string,"target_language"?: string,"translation"?: string,"user_id"?: string,"word"?: never
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "sync_user_achievements": {
              Args: { p_event?: Json }
              Returns: { achievement_id: string; newly_unlocked: boolean; unlocked_at: string }[]
            }
            "search_song_content": {
              Args: { search_query: string; source_language: string; result_limit?: number }
              Returns: {
                result_kind: string
                song_id: string
                youtube_id: string
                title: string
                artist: string | null
                thumbnail_url: string | null
                line_text: string | null
                context: string | null
                line_index: number | null
                start_time: number | null
                end_time: number | null
              }[]
            }
            "get_learning_leaderboard": {
              Args: Record<PropertyKey, never>
              Returns: {
                "average_accuracy": number
                "completed_media": number
                "display_name": string | null
                "hard_completed": number
                "pseudonym": string
                "words_covered": number
              }[]
            }
            "get_random_phrase_mix_line": {
              Args: { p_language: string; p_favorite_media: boolean; p_favorite_collections: boolean; p_excluded_video_id?: string | null; p_source_type?: string | null }
              Returns: { song_id: string | null; collection_item_id: string | null; youtube_id: string; title: string; artist: string | null; line_index: number | null; line_text: string; start_time: number; duration: number; source_type: string; source_title: string; source_slug: string; is_public: boolean | null }[]
            }
            "report_broken_phrase_mix_video": {
              Args: { p_video_id: string; p_error_code: number }
              Returns: number
            }
            "get_public_word_collections": {
              Args: { p_language?: string | null; p_search?: string | null; p_limit?: number }
              Returns: { id: string; title: string; is_public: boolean; source_language: string; item_count: number; favorite_count: number; created_at: string }[]
            }
            "save_phrase_mix_record": {
              Args: { p_streak: number }
              Returns: { daily_best: number; all_time_best: number; daily_date: string }[]
            }
            "save_learning_activity": {
              Args: { p_session_id: string; p_source: string; p_words_covered: number }
              Returns: undefined
            }
            "get_learning_word_totals": {
              Args: Record<PropertyKey, never>
              Returns: { words_covered: number; words_today: number }[]
            }
            "get_learning_daily_stats": {
              Args: { p_period: string }
              Returns: { activity_date: string; words_count: number }[]
            }
            "record_mistake_attempt": {
              Args: { p_video_id: string; p_line_id: string; p_is_correct: boolean; p_from_mistakes_page?: boolean }
              Returns: { correct_streak: number | null; resolved: boolean; total_count: number; due_count: number }[]
            }
            "get_mistake_counts": {
              Args: { p_source_language?: string }
              Returns: { total_count: number; due_count: number; resolved_mistakes_count: number }[]
            }
            "add_unknown_word": {
              Args: { p_video_id: string; p_line_id: string; p_word: string }
              Returns: { words: string[]; added: boolean; total_count: number; due_count: number; resolved_unknown_words_count: number }[]
            }
            "record_unknown_word_review": {
              Args: { p_video_id: string; p_line_id: string; p_is_correct: boolean }
              Returns: { correct_streak: number; resolved: boolean; total_count: number; due_count: number; resolved_unknown_words_count: number }[]
            },
            "remove_unknown_word": {
              Args: { p_video_id: string; p_line_id: string; p_mark_learned?: boolean }
              Returns: { total_count: number; due_count: number; resolved_unknown_words_count: number }[]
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
