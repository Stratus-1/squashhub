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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      access_events: {
        Row: {
          club_id: string
          club_member_id: string | null
          door_name: string | null
          event_type: string
          id: string
          occurred_at: string
          provider_person_id: string | null
          raw: Json | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id?: string | null
          door_name?: string | null
          event_type?: string
          id?: string
          occurred_at?: string
          provider_person_id?: string | null
          raw?: Json | null
        }
        Update: {
          club_id?: string
          club_member_id?: string | null
          door_name?: string | null
          event_type?: string
          id?: string
          occurred_at?: string
          provider_person_id?: string | null
          raw?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "access_events_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "access_events_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      access_provisioning_log: {
        Row: {
          action: string
          attempts: number
          club_id: string
          club_member_id: string | null
          created_at: string
          id: string
          provider: string
          request: Json | null
          response: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          action: string
          attempts?: number
          club_id: string
          club_member_id?: string | null
          created_at?: string
          id?: string
          provider: string
          request?: Json | null
          response?: Json | null
          status: string
        }
        Update: {
          action?: string
          attempts?: number
          club_id?: string
          club_member_id?: string | null
          created_at?: string
          id?: string
          provider?: string
          request?: Json | null
          response?: Json | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "access_provisioning_log_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "access_provisioning_log_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      account_recovery_codes: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          phone_tail: string
          requester_ip: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          phone_tail: string
          requester_ip?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          phone_tail?: string
          requester_ip?: string | null
        }
        Relationships: []
      }
      agm_ballot_candidates: {
        Row: {
          club_member_id: string | null
          id: string
          name: string
          position_id: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          club_member_id?: string | null
          id?: string
          name: string
          position_id: string
          sort?: number
        }
        Update: {
          club_member_id?: string | null
          id?: string
          name?: string
          position_id?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "agm_ballot_candidates_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "agm_ballot_positions"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_ballot_positions: {
        Row: {
          ballot_id: string
          id: string
          max_choices: number
          sort: number
          title: string
        }
        ComputedFields: never
        Insert: {
          ballot_id: string
          id?: string
          max_choices?: number
          sort?: number
          title: string
        }
        Update: {
          ballot_id?: string
          id?: string
          max_choices?: number
          sort?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "agm_ballot_positions_ballot_id_fkey"
            columns: ["ballot_id"]
            isOneToOne: false
            referencedRelation: "agm_ballots"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_ballot_receipts: {
        Row: {
          ballot_id: string
          id: string
          receipt_code: string
        }
        ComputedFields: never
        Insert: {
          ballot_id: string
          id?: string
          receipt_code: string
        }
        Update: {
          ballot_id?: string
          id?: string
          receipt_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "agm_ballot_receipts_ballot_id_fkey"
            columns: ["ballot_id"]
            isOneToOne: false
            referencedRelation: "agm_ballots"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_ballot_voters: {
        Row: {
          ballot_id: string
          club_member_id: string
          declared_at: string | null
          id: string
          token_hash: string
          voted_at: string | null
        }
        ComputedFields: never
        Insert: {
          ballot_id: string
          club_member_id: string
          declared_at?: string | null
          id?: string
          token_hash: string
          voted_at?: string | null
        }
        Update: {
          ballot_id?: string
          club_member_id?: string
          declared_at?: string | null
          id?: string
          token_hash?: string
          voted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agm_ballot_voters_ballot_id_fkey"
            columns: ["ballot_id"]
            isOneToOne: false
            referencedRelation: "agm_ballots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_ballot_voters_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_ballot_votes: {
        Row: {
          candidate_id: string | null
          position_id: string
          receipt_id: string
        }
        ComputedFields: never
        Insert: {
          candidate_id?: string | null
          position_id: string
          receipt_id: string
        }
        Update: {
          candidate_id?: string | null
          position_id?: string
          receipt_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agm_ballot_votes_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "agm_ballot_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_ballot_votes_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "agm_ballot_positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_ballot_votes_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "agm_ballot_receipts"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_ballots: {
        Row: {
          agenda: NonNullable<Json>
          agenda_finalized_at: string | null
          agenda_finalized_by: string | null
          allow_self_actions: boolean
          allow_self_vote: boolean
          club_id: string
          completed_at: string | null
          completion_note: string | null
          created_at: string
          created_by: string | null
          deadline: string
          declaration: string
          documents: NonNullable<Json>
          eligible_count: number
          id: string
          meeting_at: string | null
          meeting_details: string | null
          meeting_venue: string | null
          nomination_message: string | null
          nominations_close_at: string | null
          nominations_status: string
          opened_at: string | null
          runoff_parent_id: string | null
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          agenda?: NonNullable<Json>
          agenda_finalized_at?: string | null
          agenda_finalized_by?: string | null
          allow_self_actions?: boolean
          allow_self_vote?: boolean
          club_id: string
          completed_at?: string | null
          completion_note?: string | null
          created_at?: string
          created_by?: string | null
          deadline: string
          declaration?: string
          documents?: NonNullable<Json>
          eligible_count?: number
          id?: string
          meeting_at?: string | null
          meeting_details?: string | null
          meeting_venue?: string | null
          nomination_message?: string | null
          nominations_close_at?: string | null
          nominations_status?: string
          opened_at?: string | null
          runoff_parent_id?: string | null
          status?: string
          title: string
        }
        Update: {
          agenda?: NonNullable<Json>
          agenda_finalized_at?: string | null
          agenda_finalized_by?: string | null
          allow_self_actions?: boolean
          allow_self_vote?: boolean
          club_id?: string
          completed_at?: string | null
          completion_note?: string | null
          created_at?: string
          created_by?: string | null
          deadline?: string
          declaration?: string
          documents?: NonNullable<Json>
          eligible_count?: number
          id?: string
          meeting_at?: string | null
          meeting_details?: string | null
          meeting_venue?: string | null
          nomination_message?: string | null
          nominations_close_at?: string | null
          nominations_status?: string
          opened_at?: string | null
          runoff_parent_id?: string | null
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "agm_ballots_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_ballots_runoff_parent_id_fkey"
            columns: ["runoff_parent_id"]
            isOneToOne: false
            referencedRelation: "agm_ballots"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_invitees: {
        Row: {
          ballot_id: string
          club_member_id: string
          created_at: string
          id: string
          rsvp: string | null
          rsvp_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          ballot_id: string
          club_member_id: string
          created_at?: string
          id?: string
          rsvp?: string | null
          rsvp_at?: string | null
          token_hash: string
        }
        Update: {
          ballot_id?: string
          club_member_id?: string
          created_at?: string
          id?: string
          rsvp?: string | null
          rsvp_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "agm_invitees_ballot_id_fkey"
            columns: ["ballot_id"]
            isOneToOne: false
            referencedRelation: "agm_ballots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_invitees_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_nomination_supporters: {
        Row: {
          ballot_id: string
          created_at: string
          id: string
          nomination_id: string
          supporter_member_id: string
        }
        ComputedFields: never
        Insert: {
          ballot_id: string
          created_at?: string
          id?: string
          nomination_id: string
          supporter_member_id: string
        }
        Update: {
          ballot_id?: string
          created_at?: string
          id?: string
          nomination_id?: string
          supporter_member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agm_nomination_supporters_ballot_id_fkey"
            columns: ["ballot_id"]
            isOneToOne: false
            referencedRelation: "agm_ballots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_nomination_supporters_nomination_id_fkey"
            columns: ["nomination_id"]
            isOneToOne: false
            referencedRelation: "agm_nominations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_nomination_supporters_supporter_member_id_fkey"
            columns: ["supporter_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_nominations: {
        Row: {
          ballot_id: string
          created_at: string
          id: string
          nominated_by: string
          nominee_member_id: string
          position_id: string
          responded_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          ballot_id: string
          created_at?: string
          id?: string
          nominated_by: string
          nominee_member_id: string
          position_id: string
          responded_at?: string | null
          status?: string
        }
        Update: {
          ballot_id?: string
          created_at?: string
          id?: string
          nominated_by?: string
          nominee_member_id?: string
          position_id?: string
          responded_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "agm_nominations_ballot_id_fkey"
            columns: ["ballot_id"]
            isOneToOne: false
            referencedRelation: "agm_ballots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_nominations_nominated_by_fkey"
            columns: ["nominated_by"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_nominations_nominee_member_id_fkey"
            columns: ["nominee_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_nominations_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "agm_ballot_positions"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_nominator_old_tokens: {
        Row: {
          nominator_id: string
          replaced_at: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          nominator_id: string
          replaced_at?: string
          token_hash: string
        }
        Update: {
          nominator_id?: string
          replaced_at?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "agm_nominator_old_tokens_nominator_id_fkey"
            columns: ["nominator_id"]
            isOneToOne: false
            referencedRelation: "agm_nominators"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_nominators: {
        Row: {
          ballot_id: string
          club_member_id: string
          created_at: string
          id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          ballot_id: string
          club_member_id: string
          created_at?: string
          id?: string
          token_hash: string
        }
        Update: {
          ballot_id?: string
          club_member_id?: string
          created_at?: string
          id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "agm_nominators_ballot_id_fkey"
            columns: ["ballot_id"]
            isOneToOne: false
            referencedRelation: "agm_ballots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_nominators_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_preview_tokens: {
        Row: {
          ballot_id: string
          club_member_id: string
          created_at: string
          expires_at: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          ballot_id: string
          club_member_id: string
          created_at?: string
          expires_at?: string
          token_hash: string
        }
        Update: {
          ballot_id?: string
          club_member_id?: string
          created_at?: string
          expires_at?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "agm_preview_tokens_ballot_id_fkey"
            columns: ["ballot_id"]
            isOneToOne: false
            referencedRelation: "agm_ballots"
            referencedColumns: ["id"]
          },
        ]
      }
      agm_proxies: {
        Row: {
          ballot_id: string
          created_at: string
          grantor_member_id: string
          id: string
          proxy_member_id: string
          responded_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          ballot_id: string
          created_at?: string
          grantor_member_id: string
          id?: string
          proxy_member_id: string
          responded_at?: string | null
          status?: string
        }
        Update: {
          ballot_id?: string
          created_at?: string
          grantor_member_id?: string
          id?: string
          proxy_member_id?: string
          responded_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "agm_proxies_ballot_id_fkey"
            columns: ["ballot_id"]
            isOneToOne: false
            referencedRelation: "agm_ballots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_proxies_grantor_member_id_fkey"
            columns: ["grantor_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agm_proxies_proxy_member_id_fkey"
            columns: ["proxy_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_assist_interactions: {
        Row: {
          action_args: Json | null
          action_name: string | null
          after_data: Json | null
          assistant_answer: string | null
          attachments: NonNullable<Json>
          before_data: Json | null
          bug_report_id: string | null
          club_id: string | null
          confirmed_at: string | null
          context: NonNullable<Json>
          conversation_id: string | null
          created_at: string
          error: string | null
          escalation_reason: string | null
          executed_at: string | null
          expires_at: string | null
          id: string
          interpretation: string | null
          kind: string
          member_id: string | null
          preview: Json | null
          request_text: string | null
          result: Json | null
          retry_of: string | null
          reversible: boolean
          role: string | null
          rollback_of: string | null
          rolled_back_by: string | null
          status: string
          ticket_id: string | null
          transcript_used: boolean
          triage: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_args?: Json | null
          action_name?: string | null
          after_data?: Json | null
          assistant_answer?: string | null
          attachments?: NonNullable<Json>
          before_data?: Json | null
          bug_report_id?: string | null
          club_id?: string | null
          confirmed_at?: string | null
          context?: NonNullable<Json>
          conversation_id?: string | null
          created_at?: string
          error?: string | null
          escalation_reason?: string | null
          executed_at?: string | null
          expires_at?: string | null
          id?: string
          interpretation?: string | null
          kind?: string
          member_id?: string | null
          preview?: Json | null
          request_text?: string | null
          result?: Json | null
          retry_of?: string | null
          reversible?: boolean
          role?: string | null
          rollback_of?: string | null
          rolled_back_by?: string | null
          status?: string
          ticket_id?: string | null
          transcript_used?: boolean
          triage?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          action_args?: Json | null
          action_name?: string | null
          after_data?: Json | null
          assistant_answer?: string | null
          attachments?: NonNullable<Json>
          before_data?: Json | null
          bug_report_id?: string | null
          club_id?: string | null
          confirmed_at?: string | null
          context?: NonNullable<Json>
          conversation_id?: string | null
          created_at?: string
          error?: string | null
          escalation_reason?: string | null
          executed_at?: string | null
          expires_at?: string | null
          id?: string
          interpretation?: string | null
          kind?: string
          member_id?: string | null
          preview?: Json | null
          request_text?: string | null
          result?: Json | null
          retry_of?: string | null
          reversible?: boolean
          role?: string | null
          rollback_of?: string | null
          rolled_back_by?: string | null
          status?: string
          ticket_id?: string | null
          transcript_used?: boolean
          triage?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_assist_interactions_bug_report_id_fkey"
            columns: ["bug_report_id"]
            isOneToOne: false
            referencedRelation: "ai_bug_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_assist_interactions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_assist_interactions_retry_of_fkey"
            columns: ["retry_of"]
            isOneToOne: false
            referencedRelation: "ai_assist_interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_assist_interactions_rollback_of_fkey"
            columns: ["rollback_of"]
            isOneToOne: false
            referencedRelation: "ai_assist_interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_assist_interactions_rolled_back_by_fkey"
            columns: ["rolled_back_by"]
            isOneToOne: false
            referencedRelation: "ai_assist_interactions"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_bug_reports: {
        Row: {
          actual_behaviour: string
          club_id: string | null
          created_at: string
          evidence: string
          expected_behaviour: string
          feature: string
          fingerprint: string
          first_seen_at: string
          id: string
          last_seen_at: string
          occurrence_log: NonNullable<Json>
          occurrences: number
          related_ids: NonNullable<Json>
          reopened_count: number
          reporter_role: string | null
          reporter_user_id: string | null
          reproduction: string | null
          resolution_note: string | null
          screen: string | null
          severity: string
          status: string
          title: string
          updated_at: string
          verification: string
        }
        ComputedFields: never
        Insert: {
          actual_behaviour: string
          club_id?: string | null
          created_at?: string
          evidence: string
          expected_behaviour: string
          feature: string
          fingerprint: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          occurrence_log?: NonNullable<Json>
          occurrences?: number
          related_ids?: NonNullable<Json>
          reopened_count?: number
          reporter_role?: string | null
          reporter_user_id?: string | null
          reproduction?: string | null
          resolution_note?: string | null
          screen?: string | null
          severity?: string
          status?: string
          title: string
          updated_at?: string
          verification?: string
        }
        Update: {
          actual_behaviour?: string
          club_id?: string | null
          created_at?: string
          evidence?: string
          expected_behaviour?: string
          feature?: string
          fingerprint?: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          occurrence_log?: NonNullable<Json>
          occurrences?: number
          related_ids?: NonNullable<Json>
          reopened_count?: number
          reporter_role?: string | null
          reporter_user_id?: string | null
          reproduction?: string | null
          resolution_note?: string | null
          screen?: string | null
          severity?: string
          status?: string
          title?: string
          updated_at?: string
          verification?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_bug_reports_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_conversations: {
        Row: {
          club_id: string | null
          club_member_id: string | null
          created_at: string
          id: string
          title: string | null
          updated_at: string
          user_id: string
          workflow_key: string | null
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          club_member_id?: string | null
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id: string
          workflow_key?: string | null
        }
        Update: {
          club_id?: string | null
          club_member_id?: string | null
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id?: string
          workflow_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversations_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_conversations_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_feedback: {
        Row: {
          answer: string | null
          club_id: string | null
          conversation_id: string | null
          created_at: string
          id: string
          question: string
          rating: string | null
          route: string | null
          topic: string | null
          unanswered: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          club_id?: string | null
          conversation_id?: string | null
          created_at?: string
          id?: string
          question: string
          rating?: string | null
          route?: string | null
          topic?: string | null
          unanswered?: boolean
          user_id: string
        }
        Update: {
          answer?: string | null
          club_id?: string | null
          conversation_id?: string | null
          created_at?: string
          id?: string
          question?: string
          rating?: string | null
          route?: string | null
          topic?: string | null
          unanswered?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_feedback_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_feedback_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          action_key: string | null
          action_params: NonNullable<Json>
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
          workflow_key: string | null
          workflow_step: number | null
        }
        ComputedFields: never
        Insert: {
          action_key?: string | null
          action_params?: NonNullable<Json>
          content?: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
          workflow_key?: string | null
          workflow_step?: number | null
        }
        Update: {
          action_key?: string | null
          action_params?: NonNullable<Json>
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
          workflow_key?: string | null
          workflow_step?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_user_preferences: {
        Row: {
          created_at: string
          rate: number
          response_style: string | null
          speak_replies: boolean
          updated_at: string
          user_id: string
          voice: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          rate?: number
          response_style?: string | null
          speak_replies?: boolean
          updated_at?: string
          user_id: string
          voice?: string | null
        }
        Update: {
          created_at?: string
          rate?: number
          response_style?: string | null
          speak_replies?: boolean
          updated_at?: string
          user_id?: string
          voice?: string | null
        }
        Relationships: []
      }
      app_releases: {
        Row: {
          build_id: string
          created_at: string
          id: string
          notes: string | null
          released_at: string
          rollout_percent: number
          severity: string
          target_club_ids: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          build_id: string
          created_at?: string
          id?: string
          notes?: string | null
          released_at?: string
          rollout_percent?: number
          severity?: string
          target_club_ids?: string[]
          updated_at?: string
        }
        Update: {
          build_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          released_at?: string
          rollout_percent?: number
          severity?: string
          target_club_ids?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          created_at: string
          key: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          value: string
        }
        Update: {
          created_at?: string
          key?: string
          value?: string
        }
        Relationships: []
      }
      association_affiliated_clubs: {
        Row: {
          association_tenant_id: string
          club_id: string
          created_at: string
          id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          association_tenant_id: string
          club_id: string
          created_at?: string
          id?: string
          status?: string
          updated_at?: string
        }
        Update: {
          association_tenant_id?: string
          club_id?: string
          created_at?: string
          id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "association_affiliated_clubs_association_tenant_id_fkey"
            columns: ["association_tenant_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "association_affiliated_clubs_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      association_fee_items: {
        Row: {
          active: boolean
          amount: number
          association_club_id: string
          basis: string
          created_at: string
          created_by: string | null
          direction: string
          due_day: number | null
          due_month: number | null
          id: string
          label: string
          league_association_id: string | null
          league_id: string | null
          notes: string | null
          season_year: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount?: number
          association_club_id: string
          basis?: string
          created_at?: string
          created_by?: string | null
          direction?: string
          due_day?: number | null
          due_month?: number | null
          id?: string
          label: string
          league_association_id?: string | null
          league_id?: string | null
          notes?: string | null
          season_year?: number | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount?: number
          association_club_id?: string
          basis?: string
          created_at?: string
          created_by?: string | null
          direction?: string
          due_day?: number | null
          due_month?: number | null
          id?: string
          label?: string
          league_association_id?: string | null
          league_id?: string | null
          notes?: string | null
          season_year?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "association_fee_items_association_club_id_fkey"
            columns: ["association_club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "association_fee_items_league_association_id_fkey"
            columns: ["league_association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "association_fee_items_league_association_id_fkey"
            columns: ["league_association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "association_fee_items_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
        ]
      }
      association_ranking_settings: {
        Row: {
          association_id: string
          best_n: number
          clean_sweep_bonus: number
          close_loss_bonus: number
          created_at: string
          league_step: number
          loss_points: number
          opponent_scale: number
          position_step: number
          position_top_weight: number
          provisional_enabled: boolean
          provisional_min_matches: number
          provisional_start_points: number
          reserve_factor: number
          season_decay: NonNullable<Json>
          updated_at: string
          win_points: number
        }
        ComputedFields: never
        Insert: {
          association_id: string
          best_n?: number
          clean_sweep_bonus?: number
          close_loss_bonus?: number
          created_at?: string
          league_step?: number
          loss_points?: number
          opponent_scale?: number
          position_step?: number
          position_top_weight?: number
          provisional_enabled?: boolean
          provisional_min_matches?: number
          provisional_start_points?: number
          reserve_factor?: number
          season_decay?: NonNullable<Json>
          updated_at?: string
          win_points?: number
        }
        Update: {
          association_id?: string
          best_n?: number
          clean_sweep_bonus?: number
          close_loss_bonus?: number
          created_at?: string
          league_step?: number
          loss_points?: number
          opponent_scale?: number
          position_step?: number
          position_top_weight?: number
          provisional_enabled?: boolean
          provisional_min_matches?: number
          provisional_start_points?: number
          reserve_factor?: number
          season_decay?: NonNullable<Json>
          updated_at?: string
          win_points?: number
        }
        Relationships: []
      }
      audit_events: {
        Row: {
          action: string
          actor_label: string | null
          actor_user_id: string | null
          after_data: Json | null
          before_data: Json | null
          club_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          org_id: string | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_label?: string | null
          actor_user_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          club_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          org_id?: string | null
          reason?: string | null
        }
        Update: {
          action?: string
          actor_label?: string | null
          actor_user_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          club_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          org_id?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      badge_definitions: {
        Row: {
          category: string
          created_at: string
          criteria: NonNullable<Json>
          description: string
          icon: string
          id: string
          name: string
          slug: string
          xp_reward: number
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          criteria?: NonNullable<Json>
          description: string
          icon?: string
          id?: string
          name: string
          slug: string
          xp_reward?: number
        }
        Update: {
          category?: string
          created_at?: string
          criteria?: NonNullable<Json>
          description?: string
          icon?: string
          id?: string
          name?: string
          slug?: string
          xp_reward?: number
        }
        Relationships: []
      }
      bar_cash_ups: {
        Row: {
          actor_user_id: string | null
          card_counted: number | null
          card_expected: number | null
          closed_by_device: string | null
          closed_by_name: string | null
          club_id: string
          counted_cash: number
          created_at: string
          expected_cash: number
          id: string
          note: string | null
          period_end: string
          period_start: string
          tips_paid_at_cash_up: number
          totals: NonNullable<Json>
          variance: number
          write_off_amount: number
          written_off: boolean
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          card_counted?: number | null
          card_expected?: number | null
          closed_by_device?: string | null
          closed_by_name?: string | null
          club_id: string
          counted_cash: number
          created_at?: string
          expected_cash: number
          id: string
          note?: string | null
          period_end: string
          period_start: string
          tips_paid_at_cash_up?: number
          totals: NonNullable<Json>
          variance: number
          write_off_amount?: number
          written_off?: boolean
        }
        Update: {
          actor_user_id?: string | null
          card_counted?: number | null
          card_expected?: number | null
          closed_by_device?: string | null
          closed_by_name?: string | null
          club_id?: string
          counted_cash?: number
          created_at?: string
          expected_cash?: number
          id?: string
          note?: string | null
          period_end?: string
          period_start?: string
          tips_paid_at_cash_up?: number
          totals?: NonNullable<Json>
          variance?: number
          write_off_amount?: number
          written_off?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "bar_cash_ups_closed_by_device_fkey"
            columns: ["closed_by_device"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_cash_ups_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_club_use_requests: {
        Row: {
          club_id: string
          created_at: string
          device_id: string
          id: string
          payload: NonNullable<Json>
          result: NonNullable<Json>
          staff_name: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          device_id: string
          id: string
          payload: NonNullable<Json>
          result: NonNullable<Json>
          staff_name: string
        }
        Update: {
          club_id?: string
          created_at?: string
          device_id?: string
          id?: string
          payload?: NonNullable<Json>
          result?: NonNullable<Json>
          staff_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_club_use_requests_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_club_use_requests_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_counter_devices: {
        Row: {
          active: boolean
          club_id: string
          created_at: string
          created_by: string | null
          id: string
          label: string
          pin_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          club_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string
          pin_hash: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          club_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string
          pin_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_counter_devices_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_counter_sessions: {
        Row: {
          club_id: string
          created_at: string
          device_id: string
          expires_at: string
          id: string
          last_seen_at: string
          revoked_at: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          device_id: string
          expires_at?: string
          id?: string
          last_seen_at?: string
          revoked_at?: string | null
          token?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          device_id?: string
          expires_at?: string
          id?: string
          last_seen_at?: string
          revoked_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_counter_sessions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_counter_sessions_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_guest_tabs: {
        Row: {
          closed_at: string | null
          club_id: string
          club_member_id: string | null
          counter_device_id: string | null
          created_at: string
          guest_name: string
          guest_phone: string | null
          id: string
          opened_at: string
          opened_source: string
          operator_name: string | null
          payment_confirmed_at: string | null
          payment_confirmed_by_device: string | null
          payment_confirmed_by_user: string | null
          settled_method: string | null
          status: string
          token: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          club_id: string
          club_member_id?: string | null
          counter_device_id?: string | null
          created_at?: string
          guest_name: string
          guest_phone?: string | null
          id?: string
          opened_at?: string
          opened_source?: string
          operator_name?: string | null
          payment_confirmed_at?: string | null
          payment_confirmed_by_device?: string | null
          payment_confirmed_by_user?: string | null
          settled_method?: string | null
          status?: string
          token?: string
        }
        Update: {
          closed_at?: string | null
          club_id?: string
          club_member_id?: string | null
          counter_device_id?: string | null
          created_at?: string
          guest_name?: string
          guest_phone?: string | null
          id?: string
          opened_at?: string
          opened_source?: string
          operator_name?: string | null
          payment_confirmed_at?: string | null
          payment_confirmed_by_device?: string | null
          payment_confirmed_by_user?: string | null
          settled_method?: string | null
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_guest_tabs_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_guest_tabs_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_guest_tabs_counter_device_id_fkey"
            columns: ["counter_device_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_image_library: {
        Row: {
          category: string | null
          created_at: string
          id: string
          image_url: string
          keywords: string
          label: string
          source: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          id?: string
          image_url: string
          keywords?: string
          label: string
          source?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          id?: string
          image_url?: string
          keywords?: string
          label?: string
          source?: string
        }
        Relationships: []
      }
      bar_items: {
        Row: {
          active: boolean
          allow_negative_stock: boolean | null
          archived_at: string | null
          avg_unit_cost: number | null
          barcode: string | null
          category: string
          club_id: string
          consume_units: number
          cost_price: number
          created_at: string
          division: string
          id: string
          image_url: string | null
          item_kind: string
          low_stock_threshold: number
          name: string
          order_options: Json | null
          price: number
          product_group: string | null
          sellable: boolean
          sort_order: number
          stock_measure: string
          stock_parent_id: string | null
          stock_qty: number
          stock_unit_label: string | null
          stock_units: number
          unit_label: string | null
          unit_yield: number
          updated_at: string
          valid_days: number[] | null
          valid_end_time: string | null
          valid_from: string | null
          valid_start_time: string | null
          valid_to: string | null
          variant_label: string | null
          bar_club_use_unit_cost: number | null
          bar_item_on_menu: boolean | null
          bar_units_per_sale: number | null
        }
        ComputedFields:
          | "bar_club_use_unit_cost"
          | "bar_item_on_menu"
          | "bar_units_per_sale"
        Insert: {
          active?: boolean
          allow_negative_stock?: boolean | null
          archived_at?: string | null
          avg_unit_cost?: number | null
          barcode?: string | null
          category?: string
          club_id: string
          consume_units?: number
          cost_price?: number
          created_at?: string
          division?: string
          id?: string
          image_url?: string | null
          item_kind?: string
          low_stock_threshold?: number
          name: string
          order_options?: Json | null
          price?: number
          product_group?: string | null
          sellable?: boolean
          sort_order?: number
          stock_measure?: string
          stock_parent_id?: string | null
          stock_qty?: number
          stock_unit_label?: string | null
          stock_units?: number
          unit_label?: string | null
          unit_yield?: number
          updated_at?: string
          valid_days?: number[] | null
          valid_end_time?: string | null
          valid_from?: string | null
          valid_start_time?: string | null
          valid_to?: string | null
          variant_label?: string | null
        }
        Update: {
          active?: boolean
          allow_negative_stock?: boolean | null
          archived_at?: string | null
          avg_unit_cost?: number | null
          barcode?: string | null
          category?: string
          club_id?: string
          consume_units?: number
          cost_price?: number
          created_at?: string
          division?: string
          id?: string
          image_url?: string | null
          item_kind?: string
          low_stock_threshold?: number
          name?: string
          order_options?: Json | null
          price?: number
          product_group?: string | null
          sellable?: boolean
          sort_order?: number
          stock_measure?: string
          stock_parent_id?: string | null
          stock_qty?: number
          stock_unit_label?: string | null
          stock_units?: number
          unit_label?: string | null
          unit_yield?: number
          updated_at?: string
          valid_days?: number[] | null
          valid_end_time?: string | null
          valid_from?: string | null
          valid_start_time?: string | null
          valid_to?: string | null
          variant_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bar_items_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_items_stock_parent_id_fkey"
            columns: ["stock_parent_id"]
            isOneToOne: false
            referencedRelation: "bar_items"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_open_tab_reminders: {
        Row: {
          channel: string
          club_id: string
          created_at: string
          error: string | null
          id: string
          reminder_date: string
          status: string
          tab_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          club_id: string
          created_at?: string
          error?: string | null
          id?: string
          reminder_date: string
          status?: string
          tab_id: string
        }
        Update: {
          channel?: string
          club_id?: string
          created_at?: string
          error?: string | null
          id?: string
          reminder_date?: string
          status?: string
          tab_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_open_tab_reminders_tab_id_fkey"
            columns: ["tab_id"]
            isOneToOne: false
            referencedRelation: "bar_guest_tabs"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_order_events: {
        Row: {
          action: string
          actor_device_id: string | null
          actor_user_id: string | null
          club_id: string
          created_at: string
          id: string
          line_id: string | null
          order_id: string
          quantity: number | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_device_id?: string | null
          actor_user_id?: string | null
          club_id: string
          created_at?: string
          id?: string
          line_id?: string | null
          order_id: string
          quantity?: number | null
        }
        Update: {
          action?: string
          actor_device_id?: string | null
          actor_user_id?: string | null
          club_id?: string
          created_at?: string
          id?: string
          line_id?: string | null
          order_id?: string
          quantity?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "bar_order_events_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_order_events_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "bar_order_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "bar_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_order_lines: {
        Row: {
          bar_item_id: string | null
          club_id: string
          delivered_qty: number
          id: string
          item_name: string
          member_tab_entry_id: string | null
          order_id: string
          quantity: number
          ready_notified_at: string | null
          ready_notify_count: number
          ready_qty: number
          unit_price: number
          visitor_sale_id: string | null
        }
        ComputedFields: never
        Insert: {
          bar_item_id?: string | null
          club_id: string
          delivered_qty?: number
          id?: string
          item_name: string
          member_tab_entry_id?: string | null
          order_id: string
          quantity: number
          ready_notified_at?: string | null
          ready_notify_count?: number
          ready_qty?: number
          unit_price: number
          visitor_sale_id?: string | null
        }
        Update: {
          bar_item_id?: string | null
          club_id?: string
          delivered_qty?: number
          id?: string
          item_name?: string
          member_tab_entry_id?: string | null
          order_id?: string
          quantity?: number
          ready_notified_at?: string | null
          ready_notify_count?: number
          ready_qty?: number
          unit_price?: number
          visitor_sale_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bar_order_lines_bar_item_id_fkey"
            columns: ["bar_item_id"]
            isOneToOne: false
            referencedRelation: "bar_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_order_lines_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_order_lines_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "bar_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_order_lines_visitor_sale_id_fkey"
            columns: ["visitor_sale_id"]
            isOneToOne: false
            referencedRelation: "bar_visitor_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_orders: {
        Row: {
          account_charged: boolean
          club_id: string
          club_member_id: string | null
          completed_at: string | null
          created_at: string
          customer_name: string
          fulfilment: string
          guest_tab_id: string | null
          id: string
          idempotency_key: string
          location: string | null
          note: string | null
          order_number: number
          status: string
        }
        ComputedFields: never
        Insert: {
          account_charged?: boolean
          club_id: string
          club_member_id?: string | null
          completed_at?: string | null
          created_at?: string
          customer_name: string
          fulfilment: string
          guest_tab_id?: string | null
          id?: string
          idempotency_key: string
          location?: string | null
          note?: string | null
          order_number: number
          status?: string
        }
        Update: {
          account_charged?: boolean
          club_id?: string
          club_member_id?: string | null
          completed_at?: string | null
          created_at?: string
          customer_name?: string
          fulfilment?: string
          guest_tab_id?: string | null
          id?: string
          idempotency_key?: string
          location?: string | null
          note?: string | null
          order_number?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_orders_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_orders_guest_tab_id_fkey"
            columns: ["guest_tab_id"]
            isOneToOne: false
            referencedRelation: "bar_guest_tabs"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_payroll_run_lines: {
        Row: {
          calculated_salary: number | null
          club_id: string
          hourly_rate: number | null
          hours: number | null
          id: string
          pay_basis: string
          review: NonNullable<Json>
          run_id: string
          salary: number
          shift_rate: number | null
          shifts: number | null
          shifts_from: string | null
          staff_id: string
          staff_name: string
          tip_payout_id: string | null
          tips: number
        }
        ComputedFields: never
        Insert: {
          calculated_salary?: number | null
          club_id: string
          hourly_rate?: number | null
          hours?: number | null
          id?: string
          pay_basis?: string
          review?: NonNullable<Json>
          run_id: string
          salary?: number
          shift_rate?: number | null
          shifts?: number | null
          shifts_from?: string | null
          staff_id: string
          staff_name: string
          tip_payout_id?: string | null
          tips?: number
        }
        Update: {
          calculated_salary?: number | null
          club_id?: string
          hourly_rate?: number | null
          hours?: number | null
          id?: string
          pay_basis?: string
          review?: NonNullable<Json>
          run_id?: string
          salary?: number
          shift_rate?: number | null
          shifts?: number | null
          shifts_from?: string | null
          staff_id?: string
          staff_name?: string
          tip_payout_id?: string | null
          tips?: number
        }
        Relationships: [
          {
            foreignKeyName: "bar_payroll_run_lines_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_payroll_run_lines_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "bar_payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_payroll_run_lines_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_payroll_runs: {
        Row: {
          attendance_cutoff: string | null
          club_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          earned_period: string | null
          id: string
          period: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attendance_cutoff?: string | null
          club_id: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          earned_period?: string | null
          id?: string
          period: string
          status?: string
        }
        Update: {
          attendance_cutoff?: string | null
          club_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          earned_period?: string | null
          id?: string
          period?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_payroll_runs_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_sale_cost_corrections: {
        Row: {
          club_id: string
          corrected_cost: number
          created_at: string
          original_cost: number
          reason: string
          source_id: string
          source_table: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          corrected_cost: number
          created_at?: string
          original_cost: number
          reason: string
          source_id: string
          source_table: string
        }
        Update: {
          club_id?: string
          corrected_cost?: number
          created_at?: string
          original_cost?: number
          reason?: string
          source_id?: string
          source_table?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_sale_cost_corrections_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_shift_tip_allocations: {
        Row: {
          amount: number
          club_id: string
          created_at: string
          hours: number
          id: string
          staff_id: string
          staff_name: string
          tip_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          club_id: string
          created_at?: string
          hours: number
          id?: string
          staff_id: string
          staff_name: string
          tip_id: string
        }
        Update: {
          amount?: number
          club_id?: string
          created_at?: string
          hours?: number
          id?: string
          staff_id?: string
          staff_name?: string
          tip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_shift_tip_allocations_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_shift_tip_allocations_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_shift_tip_allocations_tip_id_fkey"
            columns: ["tip_id"]
            isOneToOne: false
            referencedRelation: "bar_tips"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_special_components: {
        Row: {
          club_id: string
          component_item_id: string
          created_at: string
          id: string
          quantity: number
          special_item_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          component_item_id: string
          created_at?: string
          id?: string
          quantity?: number
          special_item_id: string
        }
        Update: {
          club_id?: string
          component_item_id?: string
          created_at?: string
          id?: string
          quantity?: number
          special_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_special_components_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_special_components_component_item_id_fkey"
            columns: ["component_item_id"]
            isOneToOne: false
            referencedRelation: "bar_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_special_components_special_item_id_fkey"
            columns: ["special_item_id"]
            isOneToOne: false
            referencedRelation: "bar_items"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_staff_attendance: {
        Row: {
          club_id: string
          corrected_by: string | null
          correction_reason: string | null
          corrections: NonNullable<Json>
          end_reason: string | null
          ended_at: string | null
          entered_at: string
          id: string
          paid_start: string
          session_id: string
          shift_id: string
          staff_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          corrected_by?: string | null
          correction_reason?: string | null
          corrections?: NonNullable<Json>
          end_reason?: string | null
          ended_at?: string | null
          entered_at?: string
          id?: string
          paid_start: string
          session_id: string
          shift_id: string
          staff_id: string
        }
        Update: {
          club_id?: string
          corrected_by?: string | null
          correction_reason?: string | null
          corrections?: NonNullable<Json>
          end_reason?: string | null
          ended_at?: string | null
          entered_at?: string
          id?: string
          paid_start?: string
          session_id?: string
          shift_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_staff_attendance_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_staff_attendance_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_staff_attendance_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "bar_work_shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_staff_attendance_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_staff_salaries: {
        Row: {
          club_id: string
          hourly_rate: number
          monthly_salary: number
          pay_basis: string
          shift_rate: number
          staff_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          hourly_rate?: number
          monthly_salary?: number
          pay_basis?: string
          shift_rate?: number
          staff_id: string
          updated_at?: string
        }
        Update: {
          club_id?: string
          hourly_rate?: number
          monthly_salary?: number
          pay_basis?: string
          shift_rate?: number
          staff_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_staff_salaries_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_staff_salaries_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_stock_movements: {
        Row: {
          avg_cost_after: number | null
          avg_cost_before: number | null
          bar_item_id: string
          club_id: string
          cost_value: number | null
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          reason: string
          requested_delta: number
          sold_item_id: string | null
          source_id: string | null
          source_table: string | null
          unit_cost: number | null
          units_after: number
          units_delta: number
        }
        ComputedFields: never
        Insert: {
          avg_cost_after?: number | null
          avg_cost_before?: number | null
          bar_item_id: string
          club_id: string
          cost_value?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          reason: string
          requested_delta: number
          sold_item_id?: string | null
          source_id?: string | null
          source_table?: string | null
          unit_cost?: number | null
          units_after: number
          units_delta: number
        }
        Update: {
          avg_cost_after?: number | null
          avg_cost_before?: number | null
          bar_item_id?: string
          club_id?: string
          cost_value?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          reason?: string
          requested_delta?: number
          sold_item_id?: string | null
          source_id?: string | null
          source_table?: string | null
          unit_cost?: number | null
          units_after?: number
          units_delta?: number
        }
        Relationships: [
          {
            foreignKeyName: "bar_stock_movements_bar_item_id_fkey"
            columns: ["bar_item_id"]
            isOneToOne: false
            referencedRelation: "bar_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_stock_movements_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_stock_purchases: {
        Row: {
          bar_item_id: string
          club_id: string
          created_at: string
          id: string
          invoice_date: string
          invoice_files: NonNullable<Json>
          invoice_number: string | null
          payment_method: string
          purchased_by: string | null
          quantity: number
          quantity_units: number | null
          supplier: string | null
          supplier_note: string | null
          total_cost: number
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          bar_item_id: string
          club_id: string
          created_at?: string
          id?: string
          invoice_date?: string
          invoice_files?: NonNullable<Json>
          invoice_number?: string | null
          payment_method?: string
          purchased_by?: string | null
          quantity: number
          quantity_units?: number | null
          supplier?: string | null
          supplier_note?: string | null
          total_cost?: number
          unit_cost?: number
        }
        Update: {
          bar_item_id?: string
          club_id?: string
          created_at?: string
          id?: string
          invoice_date?: string
          invoice_files?: NonNullable<Json>
          invoice_number?: string | null
          payment_method?: string
          purchased_by?: string | null
          quantity?: number
          quantity_units?: number | null
          supplier?: string | null
          supplier_note?: string | null
          total_cost?: number
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "bar_stock_purchases_bar_item_id_fkey"
            columns: ["bar_item_id"]
            isOneToOne: false
            referencedRelation: "bar_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_stock_purchases_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_stock_purchases_purchased_by_fkey"
            columns: ["purchased_by"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_stock_take_lines: {
        Row: {
          bar_item_id: string
          counted_open_units: number | null
          counted_qty: number | null
          created_at: string
          expected_qty: number
          expected_units: number | null
          id: string
          stock_take_id: string
          unit_cost: number
          unit_yield: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bar_item_id: string
          counted_open_units?: number | null
          counted_qty?: number | null
          created_at?: string
          expected_qty?: number
          expected_units?: number | null
          id?: string
          stock_take_id: string
          unit_cost?: number
          unit_yield?: number
          updated_at?: string
        }
        Update: {
          bar_item_id?: string
          counted_open_units?: number | null
          counted_qty?: number | null
          created_at?: string
          expected_qty?: number
          expected_units?: number | null
          id?: string
          stock_take_id?: string
          unit_cost?: number
          unit_yield?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_stock_take_lines_bar_item_id_fkey"
            columns: ["bar_item_id"]
            isOneToOne: false
            referencedRelation: "bar_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_stock_take_lines_stock_take_id_fkey"
            columns: ["stock_take_id"]
            isOneToOne: false
            referencedRelation: "bar_stock_takes"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_stock_takes: {
        Row: {
          adjusted: boolean
          club_id: string
          created_at: string
          created_by: string | null
          finalised_at: string | null
          finalised_by: string | null
          id: string
          journal_ref: string | null
          notes: string | null
          posted_to_ledger: boolean
          status: string
          take_date: string
          updated_at: string
          variance_value: number | null
        }
        ComputedFields: never
        Insert: {
          adjusted?: boolean
          club_id: string
          created_at?: string
          created_by?: string | null
          finalised_at?: string | null
          finalised_by?: string | null
          id?: string
          journal_ref?: string | null
          notes?: string | null
          posted_to_ledger?: boolean
          status?: string
          take_date?: string
          updated_at?: string
          variance_value?: number | null
        }
        Update: {
          adjusted?: boolean
          club_id?: string
          created_at?: string
          created_by?: string | null
          finalised_at?: string | null
          finalised_by?: string | null
          id?: string
          journal_ref?: string | null
          notes?: string | null
          posted_to_ledger?: boolean
          status?: string
          take_date?: string
          updated_at?: string
          variance_value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "bar_stock_takes_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_tab_day_overrides: {
        Row: {
          club_id: string
          created_at: string
          granted_by_member: string | null
          granted_by_user: string
          id: string
          override_date: string
          reason: string | null
          tab_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          granted_by_member?: string | null
          granted_by_user: string
          id?: string
          override_date: string
          reason?: string | null
          tab_id: string
        }
        Update: {
          club_id?: string
          created_at?: string
          granted_by_member?: string | null
          granted_by_user?: string
          id?: string
          override_date?: string
          reason?: string | null
          tab_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_tab_day_overrides_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tab_day_overrides_tab_id_fkey"
            columns: ["tab_id"]
            isOneToOne: false
            referencedRelation: "bar_guest_tabs"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_tab_entries: {
        Row: {
          bar_item_id: string
          club_id: string
          club_member_id: string
          counter_operator_id: string | null
          counter_operator_name: string | null
          created_at: string
          id: string
          logged_by: string | null
          operator_member_id: string | null
          quantity: number
          settled: boolean
          settled_at: string | null
          signature: string | null
          source: string
          total: number
          unit_price: number
          verification_method: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          bar_item_id: string
          club_id: string
          club_member_id: string
          counter_operator_id?: string | null
          counter_operator_name?: string | null
          created_at?: string
          id?: string
          logged_by?: string | null
          operator_member_id?: string | null
          quantity?: number
          settled?: boolean
          settled_at?: string | null
          signature?: string | null
          source?: string
          total: number
          unit_price: number
          verification_method?: string | null
          verified_at?: string | null
        }
        Update: {
          bar_item_id?: string
          club_id?: string
          club_member_id?: string
          counter_operator_id?: string | null
          counter_operator_name?: string | null
          created_at?: string
          id?: string
          logged_by?: string | null
          operator_member_id?: string | null
          quantity?: number
          settled?: boolean
          settled_at?: string | null
          signature?: string | null
          source?: string
          total?: number
          unit_price?: number
          verification_method?: string | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bar_tab_entries_bar_item_id_fkey"
            columns: ["bar_item_id"]
            isOneToOne: false
            referencedRelation: "bar_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tab_entries_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tab_entries_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tab_entries_counter_operator_id_fkey"
            columns: ["counter_operator_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tab_entries_logged_by_fkey"
            columns: ["logged_by"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tab_entries_operator_member_id_fkey"
            columns: ["operator_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_tab_payment_events: {
        Row: {
          action: string
          actor_device_id: string | null
          actor_user_id: string | null
          amount: number | null
          club_id: string
          created_at: string
          id: string
          method: string | null
          reason: string | null
          tab_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_device_id?: string | null
          actor_user_id?: string | null
          amount?: number | null
          club_id: string
          created_at?: string
          id?: string
          method?: string | null
          reason?: string | null
          tab_id: string
        }
        Update: {
          action?: string
          actor_device_id?: string | null
          actor_user_id?: string | null
          amount?: number | null
          club_id?: string
          created_at?: string
          id?: string
          method?: string | null
          reason?: string | null
          tab_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_tab_payment_events_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tab_payment_events_tab_id_fkey"
            columns: ["tab_id"]
            isOneToOne: false
            referencedRelation: "bar_guest_tabs"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_tip_payouts: {
        Row: {
          actor_device_id: string | null
          actor_user_id: string | null
          amount: number
          club_id: string
          created_at: string
          id: string
          method: string
          staff_id: string
          staff_name: string
        }
        ComputedFields: never
        Insert: {
          actor_device_id?: string | null
          actor_user_id?: string | null
          amount: number
          club_id: string
          created_at?: string
          id: string
          method?: string
          staff_id: string
          staff_name: string
        }
        Update: {
          actor_device_id?: string | null
          actor_user_id?: string | null
          amount?: number
          club_id?: string
          created_at?: string
          id?: string
          method?: string
          staff_id?: string
          staff_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_tip_payouts_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tip_payouts_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_tip_transfers: {
        Row: {
          amount: number
          club_id: string
          created_at: string
          created_by: string
          from_staff_id: string
          from_staff_name: string
          id: string
          reason: string
          to_staff_id: string
          to_staff_name: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          club_id: string
          created_at?: string
          created_by: string
          from_staff_id: string
          from_staff_name: string
          id?: string
          reason: string
          to_staff_id: string
          to_staff_name: string
        }
        Update: {
          amount?: number
          club_id?: string
          created_at?: string
          created_by?: string
          from_staff_id?: string
          from_staff_name?: string
          id?: string
          reason?: string
          to_staff_id?: string
          to_staff_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "bar_tip_transfers_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tip_transfers_from_staff_id_fkey"
            columns: ["from_staff_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tip_transfers_to_staff_id_fkey"
            columns: ["to_staff_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_tips: {
        Row: {
          amount: number
          club_id: string
          club_member_id: string | null
          created_at: string
          earned_at: string | null
          id: string
          method: string | null
          sale_id: string | null
          staff_id: string
          staff_name: string
          status: string
          tab_id: string | null
          work_shift_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          club_id: string
          club_member_id?: string | null
          created_at?: string
          earned_at?: string | null
          id?: string
          method?: string | null
          sale_id?: string | null
          staff_id: string
          staff_name: string
          status?: string
          tab_id?: string | null
          work_shift_id?: string | null
        }
        Update: {
          amount?: number
          club_id?: string
          club_member_id?: string | null
          created_at?: string
          earned_at?: string | null
          id?: string
          method?: string | null
          sale_id?: string | null
          staff_id?: string
          staff_name?: string
          status?: string
          tab_id?: string | null
          work_shift_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bar_tips_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tips_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "bar_visitor_sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tips_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tips_tab_id_fkey"
            columns: ["tab_id"]
            isOneToOne: true
            referencedRelation: "bar_guest_tabs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_tips_work_shift_id_fkey"
            columns: ["work_shift_id"]
            isOneToOne: false
            referencedRelation: "bar_work_shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_visitor_sales: {
        Row: {
          bar_item_id: string
          club_id: string
          counter_device_id: string | null
          counter_operator_name: string | null
          created_at: string
          customer_type: string
          guest_tab_id: string | null
          id: string
          logged_by: string | null
          note: string | null
          operator_member_id: string | null
          payment_method: string
          payment_reference: string | null
          payment_status: string
          quantity: number
          signature: string | null
          source: string
          total: number
          unit_price: number
          visitor_name: string | null
          visitor_phone: string | null
          bar_post_sale_journal: undefined | null
          bar_unpost_sale_journal: undefined | null
        }
        ComputedFields: "bar_post_sale_journal" | "bar_unpost_sale_journal"
        Insert: {
          bar_item_id: string
          club_id: string
          counter_device_id?: string | null
          counter_operator_name?: string | null
          created_at?: string
          customer_type?: string
          guest_tab_id?: string | null
          id?: string
          logged_by?: string | null
          note?: string | null
          operator_member_id?: string | null
          payment_method: string
          payment_reference?: string | null
          payment_status?: string
          quantity: number
          signature?: string | null
          source?: string
          total: number
          unit_price: number
          visitor_name?: string | null
          visitor_phone?: string | null
        }
        Update: {
          bar_item_id?: string
          club_id?: string
          counter_device_id?: string | null
          counter_operator_name?: string | null
          created_at?: string
          customer_type?: string
          guest_tab_id?: string | null
          id?: string
          logged_by?: string | null
          note?: string | null
          operator_member_id?: string | null
          payment_method?: string
          payment_reference?: string | null
          payment_status?: string
          quantity?: number
          signature?: string | null
          source?: string
          total?: number
          unit_price?: number
          visitor_name?: string | null
          visitor_phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bar_visitor_sales_bar_item_id_fkey"
            columns: ["bar_item_id"]
            isOneToOne: false
            referencedRelation: "bar_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_visitor_sales_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_visitor_sales_counter_device_id_fkey"
            columns: ["counter_device_id"]
            isOneToOne: false
            referencedRelation: "bar_counter_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_visitor_sales_guest_tab_id_fkey"
            columns: ["guest_tab_id"]
            isOneToOne: false
            referencedRelation: "bar_guest_tabs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_visitor_sales_logged_by_fkey"
            columns: ["logged_by"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bar_visitor_sales_operator_member_id_fkey"
            columns: ["operator_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_work_shifts: {
        Row: {
          closed_at: string | null
          club_id: string
          id: string
          kind: string
          opened_at: string
          split_tips: boolean
          tip_sharing_mode: string | null
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          club_id: string
          id?: string
          kind: string
          opened_at?: string
          split_tips?: boolean
          tip_sharing_mode?: string | null
        }
        Update: {
          closed_at?: string | null
          club_id?: string
          id?: string
          kind?: string
          opened_at?: string
          split_tips?: boolean
          tip_sharing_mode?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bar_work_shifts_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_arrivals: {
        Row: {
          accuracy_m: number | null
          booking_id: string
          club_id: string
          club_member_id: string | null
          created_at: string
          distance_m: number | null
          id: string
          recorded_by: string | null
          source: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          booking_id: string
          club_id: string
          club_member_id?: string | null
          created_at?: string
          distance_m?: number | null
          id?: string
          recorded_by?: string | null
          source: string
          user_id?: string | null
        }
        Update: {
          accuracy_m?: number | null
          booking_id?: string
          club_id?: string
          club_member_id?: string | null
          created_at?: string
          distance_m?: number | null
          id?: string
          recorded_by?: string | null
          source?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "booking_arrivals_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_arrivals_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_arrivals_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_invites: {
        Row: {
          booking_id: string
          channel: string
          created_at: string
          decline_reason: string | null
          id: string
          invitee_email: string | null
          invitee_name: string | null
          invitee_phone: string | null
          inviter_id: string
          responded_at: string | null
          status: string
          token: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          channel?: string
          created_at?: string
          decline_reason?: string | null
          id?: string
          invitee_email?: string | null
          invitee_name?: string | null
          invitee_phone?: string | null
          inviter_id: string
          responded_at?: string | null
          status?: string
          token?: string
        }
        Update: {
          booking_id?: string
          channel?: string
          created_at?: string
          decline_reason?: string | null
          id?: string
          invitee_email?: string | null
          invitee_name?: string | null
          invitee_phone?: string | null
          inviter_id?: string
          responded_at?: string | null
          status?: string
          token?: string
        }
        Relationships: []
      }
      booking_penalties: {
        Row: {
          actor_user_id: string | null
          amount: number
          booking_date: string | null
          booking_id: string
          booking_start: string | null
          club_id: string
          club_member_id: string | null
          court_id: number | null
          created_at: string
          fee_payment_id: string | null
          id: string
          journal_ref: string | null
          kind: string
          reason: string | null
          status: string
          waive_reason: string | null
          waived_at: string | null
          waived_by: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          amount?: number
          booking_date?: string | null
          booking_id: string
          booking_start?: string | null
          club_id: string
          club_member_id?: string | null
          court_id?: number | null
          created_at?: string
          fee_payment_id?: string | null
          id?: string
          journal_ref?: string | null
          kind: string
          reason?: string | null
          status: string
          waive_reason?: string | null
          waived_at?: string | null
          waived_by?: string | null
        }
        Update: {
          actor_user_id?: string | null
          amount?: number
          booking_date?: string | null
          booking_id?: string
          booking_start?: string | null
          club_id?: string
          club_member_id?: string | null
          court_id?: number | null
          created_at?: string
          fee_payment_id?: string | null
          id?: string
          journal_ref?: string | null
          kind?: string
          reason?: string | null
          status?: string
          waive_reason?: string | null
          waived_at?: string | null
          waived_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "booking_penalties_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_penalties_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_slot_watches: {
        Row: {
          club_id: string
          club_member_id: string
          court_id: number
          created_at: string
          date: string
          end_time: string
          id: string
          notified_at: string | null
          start_time: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          court_id: number
          created_at?: string
          date: string
          end_time: string
          id?: string
          notified_at?: string | null
          start_time: string
          user_id: string
        }
        Update: {
          club_id?: string
          club_member_id?: string
          court_id?: number
          created_at?: string
          date?: string
          end_time?: string
          id?: string
          notified_at?: string | null
          start_time?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_slot_watches_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_slot_watches_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_slot_watches_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          booked_by_member_id: string | null
          booking_type: string
          challenge_id: string | null
          club_id: string | null
          club_member_id: string | null
          confirm_sent_at: string | null
          court_id: number
          created_at: string
          date: string
          end_time: string
          event_id: string | null
          external_booker_name: string | null
          external_id: string | null
          guest_name: string | null
          id: string
          is_friendly: boolean
          light_fee_split: string
          lights_requested: boolean
          no_show_at: string | null
          no_show_grace_minutes: number | null
          no_show_lights_off_at: string | null
          notify_channels: string[] | null
          opponent_id: string | null
          opponent_member_id: string | null
          ops_note: string | null
          ops_photo_url: string | null
          ops_purpose: string | null
          released_at: string | null
          released_reason: string | null
          reminder_hours: number | null
          reminder_sent_at: string | null
          shelly_schedule_off_id: string | null
          shelly_schedule_on_id: string | null
          source: string
          start_time: string
          status: string
          user_id: string | null
          visitor_fee_charged_at: string | null
          _booking_arrival_checked: boolean | null
          _booking_observation_enabled: boolean | null
          booking_notice_data: Json | null
          mobile_booking_row_payload: Json | null
        }
        ComputedFields:
          | "_booking_arrival_checked"
          | "_booking_observation_enabled"
          | "booking_notice_data"
          | "mobile_booking_row_payload"
        Insert: {
          booked_by_member_id?: string | null
          booking_type?: string
          challenge_id?: string | null
          club_id?: string | null
          club_member_id?: string | null
          confirm_sent_at?: string | null
          court_id: number
          created_at?: string
          date: string
          end_time: string
          event_id?: string | null
          external_booker_name?: string | null
          external_id?: string | null
          guest_name?: string | null
          id?: string
          is_friendly?: boolean
          light_fee_split?: string
          lights_requested?: boolean
          no_show_at?: string | null
          no_show_grace_minutes?: number | null
          no_show_lights_off_at?: string | null
          notify_channels?: string[] | null
          opponent_id?: string | null
          opponent_member_id?: string | null
          ops_note?: string | null
          ops_photo_url?: string | null
          ops_purpose?: string | null
          released_at?: string | null
          released_reason?: string | null
          reminder_hours?: number | null
          reminder_sent_at?: string | null
          shelly_schedule_off_id?: string | null
          shelly_schedule_on_id?: string | null
          source?: string
          start_time: string
          status?: string
          user_id?: string | null
          visitor_fee_charged_at?: string | null
        }
        Update: {
          booked_by_member_id?: string | null
          booking_type?: string
          challenge_id?: string | null
          club_id?: string | null
          club_member_id?: string | null
          confirm_sent_at?: string | null
          court_id?: number
          created_at?: string
          date?: string
          end_time?: string
          event_id?: string | null
          external_booker_name?: string | null
          external_id?: string | null
          guest_name?: string | null
          id?: string
          is_friendly?: boolean
          light_fee_split?: string
          lights_requested?: boolean
          no_show_at?: string | null
          no_show_grace_minutes?: number | null
          no_show_lights_off_at?: string | null
          notify_channels?: string[] | null
          opponent_id?: string | null
          opponent_member_id?: string | null
          ops_note?: string | null
          ops_photo_url?: string | null
          ops_purpose?: string | null
          released_at?: string | null
          released_reason?: string | null
          reminder_hours?: number | null
          reminder_sent_at?: string | null
          shelly_schedule_off_id?: string | null
          shelly_schedule_on_id?: string | null
          source?: string
          start_time?: string
          status?: string
          user_id?: string | null
          visitor_fee_charged_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bookings_booked_by_member_id_fkey"
            columns: ["booked_by_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_opponent_member_id_fkey"
            columns: ["opponent_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      capability_catalogue: {
        Row: {
          action: string
          area: string
          cap_class: string
          created_at: string
          delegable: boolean
          description: string | null
          key: string
        }
        ComputedFields: never
        Insert: {
          action: string
          area: string
          cap_class: string
          created_at?: string
          delegable?: boolean
          description?: string | null
          key: string
        }
        Update: {
          action?: string
          area?: string
          cap_class?: string
          created_at?: string
          delegable?: boolean
          description?: string | null
          key?: string
        }
        Relationships: []
      }
      capability_nominations: {
        Row: {
          capability_key: string
          club_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          last_reminded_at: string | null
          nominated_by: string
          nominee_member_id: string
          reason: string | null
          reminder_count: number
          scope: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          capability_key: string
          club_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          last_reminded_at?: string | null
          nominated_by: string
          nominee_member_id: string
          reason?: string | null
          reminder_count?: number
          scope?: string | null
          status?: string
        }
        Update: {
          capability_key?: string
          club_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          last_reminded_at?: string | null
          nominated_by?: string
          nominee_member_id?: string
          reason?: string | null
          reminder_count?: number
          scope?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "capability_nominations_capability_key_fkey"
            columns: ["capability_key"]
            isOneToOne: false
            referencedRelation: "capability_catalogue"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "capability_nominations_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "capability_nominations_nominee_member_id_fkey"
            columns: ["nominee_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      chairman_action_context: {
        Row: {
          action: string
          backend_pid: number
          club_id: string
          id: string
          member_id: string
          registration_id: string | null
          transaction_id: number
        }
        ComputedFields: never
        Insert: {
          action: string
          backend_pid?: number
          club_id: string
          id?: string
          member_id: string
          registration_id?: string | null
          transaction_id?: number
        }
        Update: {
          action?: string
          backend_pid?: number
          club_id?: string
          id?: string
          member_id?: string
          registration_id?: string | null
          transaction_id?: number
        }
        Relationships: []
      }
      chairman_emergency_requests: {
        Row: {
          club_id: string
          completed_at: string | null
          created_at: string
          id: string
          initiated_by: string
          proposed_member_id: string
          reason: string
          status: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          initiated_by: string
          proposed_member_id: string
          reason: string
          status?: string
        }
        Update: {
          club_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          initiated_by?: string
          proposed_member_id?: string
          reason?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "chairman_emergency_requests_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chairman_emergency_requests_proposed_member_id_fkey"
            columns: ["proposed_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      chairman_emergency_votes: {
        Row: {
          created_at: string
          id: string
          request_id: string
          voter_member_id: string
          voter_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          request_id: string
          voter_member_id: string
          voter_user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          request_id?: string
          voter_member_id?: string
          voter_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chairman_emergency_votes_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "chairman_emergency_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chairman_emergency_votes_voter_member_id_fkey"
            columns: ["voter_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      chairman_handovers: {
        Row: {
          accepted_at: string | null
          cancelled_at: string | null
          club_id: string
          completed_at: string | null
          created_at: string
          created_by: string
          effective_at: string | null
          from_member_id: string
          id: string
          status: string
          to_member_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          cancelled_at?: string | null
          club_id: string
          completed_at?: string | null
          created_at?: string
          created_by: string
          effective_at?: string | null
          from_member_id: string
          id?: string
          status?: string
          to_member_id: string
        }
        Update: {
          accepted_at?: string | null
          cancelled_at?: string | null
          club_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string
          effective_at?: string | null
          from_member_id?: string
          id?: string
          status?: string
          to_member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chairman_handovers_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chairman_handovers_from_member_id_fkey"
            columns: ["from_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chairman_handovers_to_member_id_fkey"
            columns: ["to_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      challenge_schedules: {
        Row: {
          booking_id: string | null
          challenge_id: string
          court_id: number | null
          created_at: string
          end_time: string
          expires_at: string
          id: string
          proposed_by: string
          proposed_date: string
          start_time: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          booking_id?: string | null
          challenge_id: string
          court_id?: number | null
          created_at?: string
          end_time: string
          expires_at?: string
          id?: string
          proposed_by: string
          proposed_date: string
          start_time: string
          status?: string
          updated_at?: string
        }
        Update: {
          booking_id?: string | null
          challenge_id?: string
          court_id?: number | null
          created_at?: string
          end_time?: string
          expires_at?: string
          id?: string
          proposed_by?: string
          proposed_date?: string
          start_time?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "challenge_schedules_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenge_schedules_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenge_schedules_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
        ]
      }
      challenges: {
        Row: {
          challenger_id: string
          challenger_member_id: string | null
          club_id: string | null
          confirmed_by: string | null
          counter_date: string | null
          counter_time: string | null
          court_id: number | null
          created_at: string
          expires_at: string
          id: string
          opponent_id: string | null
          opponent_member_id: string | null
          proposed_date: string | null
          proposed_time: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          challenger_id: string
          challenger_member_id?: string | null
          club_id?: string | null
          confirmed_by?: string | null
          counter_date?: string | null
          counter_time?: string | null
          court_id?: number | null
          created_at?: string
          expires_at?: string
          id?: string
          opponent_id?: string | null
          opponent_member_id?: string | null
          proposed_date?: string | null
          proposed_time?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          challenger_id?: string
          challenger_member_id?: string | null
          club_id?: string | null
          confirmed_by?: string | null
          counter_date?: string | null
          counter_time?: string | null
          court_id?: number | null
          created_at?: string
          expires_at?: string
          id?: string
          opponent_id?: string | null
          opponent_member_id?: string | null
          proposed_date?: string | null
          proposed_time?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "challenges_challenger_member_id_fkey"
            columns: ["challenger_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenges_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenges_opponent_member_id_fkey"
            columns: ["opponent_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      champ_device_reservations: {
        Row: {
          club_id: string
          created_at: string
          last_revision: number
          last_state: Json | null
          match_id: string
          owner_access_id: string | null
          owner_label: string | null
          owner_user_id: string | null
          revoked_at: string | null
          session_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          last_revision?: number
          last_state?: Json | null
          match_id: string
          owner_access_id?: string | null
          owner_label?: string | null
          owner_user_id?: string | null
          revoked_at?: string | null
          session_id: string
        }
        Update: {
          club_id?: string
          created_at?: string
          last_revision?: number
          last_state?: Json | null
          match_id?: string
          owner_access_id?: string | null
          owner_label?: string | null
          owner_user_id?: string | null
          revoked_at?: string | null
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "champ_device_reservations_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "champ_device_reservations_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "club_champs_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      champ_device_write_context: {
        Row: {
          backend_pid: number
          id: string
          match_id: string
          session_id: string
          transaction_id: number
        }
        ComputedFields: never
        Insert: {
          backend_pid?: number
          id?: string
          match_id: string
          session_id: string
          transaction_id?: number
        }
        Update: {
          backend_pid?: number
          id?: string
          match_id?: string
          session_id?: string
          transaction_id?: number
        }
        Relationships: []
      }
      champ_doubles_pairs: {
        Row: {
          accepted_at: string | null
          champ_id: string
          created_at: string
          group_number: number
          id: string
          locked_at: string | null
          member_a: string
          member_b: string
          note: string | null
          origin: string
          payer_member_id: string | null
          pays_for_partner: boolean
          proposed_by: string
          responded_at: string | null
          responded_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          champ_id: string
          created_at?: string
          group_number: number
          id?: string
          locked_at?: string | null
          member_a: string
          member_b: string
          note?: string | null
          origin?: string
          payer_member_id?: string | null
          pays_for_partner?: boolean
          proposed_by: string
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          champ_id?: string
          created_at?: string
          group_number?: number
          id?: string
          locked_at?: string | null
          member_a?: string
          member_b?: string
          note?: string | null
          origin?: string
          payer_member_id?: string | null
          pays_for_partner?: boolean
          proposed_by?: string
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "champ_doubles_pairs_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "champ_doubles_pairs_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "champ_doubles_pairs_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "champ_doubles_pairs_member_a_fkey"
            columns: ["member_a"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "champ_doubles_pairs_member_b_fkey"
            columns: ["member_b"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "champ_doubles_pairs_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "champ_doubles_pairs_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      champ_marker_locks: {
        Row: {
          created_at: string
          heartbeat_at: string
          match_id: string
          scoring_mode: string
          takeover_declined_at: string | null
          takeover_requested_at: string | null
          takeover_requested_by: string | null
          takeover_requested_name: string | null
          user_id: string
          user_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          heartbeat_at?: string
          match_id: string
          scoring_mode?: string
          takeover_declined_at?: string | null
          takeover_requested_at?: string | null
          takeover_requested_by?: string | null
          takeover_requested_name?: string | null
          user_id: string
          user_name?: string
        }
        Update: {
          created_at?: string
          heartbeat_at?: string
          match_id?: string
          scoring_mode?: string
          takeover_declined_at?: string | null
          takeover_requested_at?: string | null
          takeover_requested_by?: string | null
          takeover_requested_name?: string | null
          user_id?: string
          user_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "champ_marker_locks_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "club_champs_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      champ_payment_claim_allocations: {
        Row: {
          amount_cents: number
          claim_id: string
          club_member_id: string
          created_at: string
          created_by: string | null
          credit_cents: number
          fee_payment_id: string | null
          id: string
          registration_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          claim_id: string
          club_member_id: string
          created_at?: string
          created_by?: string | null
          credit_cents?: number
          fee_payment_id?: string | null
          id?: string
          registration_id?: string | null
        }
        Update: {
          amount_cents?: number
          claim_id?: string
          club_member_id?: string
          created_at?: string
          created_by?: string | null
          credit_cents?: number
          fee_payment_id?: string | null
          id?: string
          registration_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "champ_payment_claim_allocations_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: false
            referencedRelation: "champ_payment_claims"
            referencedColumns: ["id"]
          },
        ]
      }
      champ_payment_claims: {
        Row: {
          amount_cents: number
          champ_id: string
          claimant_user_id: string | null
          club_id: string
          created_at: string
          id: string
          method: string
          paid_on: string | null
          proof_path: string | null
          recorded_by_admin: boolean
          reference: string | null
          review_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          champ_id: string
          claimant_user_id?: string | null
          club_id: string
          created_at?: string
          id?: string
          method: string
          paid_on?: string | null
          proof_path?: string | null
          recorded_by_admin?: boolean
          reference?: string | null
          review_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          champ_id?: string
          claimant_user_id?: string | null
          club_id?: string
          created_at?: string
          id?: string
          method?: string
          paid_on?: string | null
          proof_path?: string | null
          recorded_by_admin?: boolean
          reference?: string | null
          review_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      champ_result_notifications: {
        Row: {
          attempts: number
          body: string | null
          champ_id: string
          channel: string
          club_id: string
          club_member_id: string
          created_at: string
          error: string | null
          id: string
          match_id: string | null
          processed_at: string | null
          result_key: string
          result_stage: string | null
          status: string
          subject: string | null
          updated_at: string
          won: boolean | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body?: string | null
          champ_id: string
          channel: string
          club_id: string
          club_member_id: string
          created_at?: string
          error?: string | null
          id?: string
          match_id?: string | null
          processed_at?: string | null
          result_key: string
          result_stage?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
          won?: boolean | null
        }
        Update: {
          attempts?: number
          body?: string | null
          champ_id?: string
          channel?: string
          club_id?: string
          club_member_id?: string
          created_at?: string
          error?: string | null
          id?: string
          match_id?: string | null
          processed_at?: string | null
          result_key?: string
          result_stage?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
          won?: boolean | null
        }
        Relationships: []
      }
      champ_round_date_audit: {
        Row: {
          champ_id: string
          changed_by: string | null
          club_id: string
          created_at: string
          fixtures_affected: number
          fixtures_protected: number
          id: string
          new_play_by: string | null
          old_play_by: string | null
          round_number: number | null
          scope: string
          stage_key: string | null
        }
        ComputedFields: never
        Insert: {
          champ_id: string
          changed_by?: string | null
          club_id: string
          created_at?: string
          fixtures_affected?: number
          fixtures_protected?: number
          id?: string
          new_play_by?: string | null
          old_play_by?: string | null
          round_number?: number | null
          scope: string
          stage_key?: string | null
        }
        Update: {
          champ_id?: string
          changed_by?: string | null
          club_id?: string
          created_at?: string
          fixtures_affected?: number
          fixtures_protected?: number
          id?: string
          new_play_by?: string | null
          old_play_by?: string | null
          round_number?: number | null
          scope?: string
          stage_key?: string | null
        }
        Relationships: []
      }
      club_afs_statements: {
        Row: {
          approved_at: string
          approved_name: string | null
          club_id: string
          created_at: string
          created_by: string
          document_id: string | null
          format: string
          id: string
          snapshot: NonNullable<Json>
          version: number
          year_end: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string
          approved_name?: string | null
          club_id: string
          created_at?: string
          created_by: string
          document_id?: string | null
          format: string
          id?: string
          snapshot?: NonNullable<Json>
          version?: number
          year_end: string
        }
        Update: {
          approved_at?: string
          approved_name?: string | null
          club_id?: string
          created_at?: string
          created_by?: string
          document_id?: string | null
          format?: string
          id?: string
          snapshot?: NonNullable<Json>
          version?: number
          year_end?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_afs_statements_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_afs_statements_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "club_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      club_afs_templates: {
        Row: {
          account_mapping: NonNullable<Json>
          club_id: string
          created_at: string
          prior_figures: NonNullable<Json>
          sections: NonNullable<Json>
          settings: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          account_mapping?: NonNullable<Json>
          club_id: string
          created_at?: string
          prior_figures?: NonNullable<Json>
          sections?: NonNullable<Json>
          settings?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_mapping?: NonNullable<Json>
          club_id?: string
          created_at?: string
          prior_figures?: NonNullable<Json>
          sections?: NonNullable<Json>
          settings?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_afs_templates_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_ai_settings: {
        Row: {
          actions_enabled: boolean
          audience: string
          club_id: string
          created_at: string
          default_rate: number
          default_voice: string | null
          enabled: boolean
          response_style: string
          text_chat_enabled: boolean
          updated_at: string
          voice_input_enabled: boolean
          voice_output_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          actions_enabled?: boolean
          audience?: string
          club_id: string
          created_at?: string
          default_rate?: number
          default_voice?: string | null
          enabled?: boolean
          response_style?: string
          text_chat_enabled?: boolean
          updated_at?: string
          voice_input_enabled?: boolean
          voice_output_enabled?: boolean
        }
        Update: {
          actions_enabled?: boolean
          audience?: string
          club_id?: string
          created_at?: string
          default_rate?: number
          default_voice?: string | null
          enabled?: boolean
          response_style?: string
          text_chat_enabled?: boolean
          updated_at?: string
          voice_input_enabled?: boolean
          voice_output_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "club_ai_settings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_approval_approvers: {
        Row: {
          club_id: string
          created_at: string
          decline_reason: string | null
          id: string
          member_id: string
          request_id: string
          signature_path: string | null
          signed_at: string | null
          signed_via: string | null
          status: string
          token_hash: string | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          decline_reason?: string | null
          id?: string
          member_id: string
          request_id: string
          signature_path?: string | null
          signed_at?: string | null
          signed_via?: string | null
          status?: string
          token_hash?: string | null
        }
        Update: {
          club_id?: string
          created_at?: string
          decline_reason?: string | null
          id?: string
          member_id?: string
          request_id?: string
          signature_path?: string | null
          signed_at?: string | null
          signed_via?: string | null
          status?: string
          token_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_approval_approvers_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_approval_approvers_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_approval_approvers_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "club_approval_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      club_approval_attachments: {
        Row: {
          club_id: string
          created_at: string
          file_name: string
          id: string
          mime_type: string | null
          path: string
          request_id: string
          size_bytes: number | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          file_name: string
          id?: string
          mime_type?: string | null
          path: string
          request_id: string
          size_bytes?: number | null
        }
        Update: {
          club_id?: string
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          path?: string
          request_id?: string
          size_bytes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "club_approval_attachments_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_approval_attachments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "club_approval_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      club_approval_events: {
        Row: {
          actor_member_id: string | null
          club_id: string
          created_at: string
          id: string
          kind: string
          note: string | null
          request_id: string
        }
        ComputedFields: never
        Insert: {
          actor_member_id?: string | null
          club_id: string
          created_at?: string
          id?: string
          kind: string
          note?: string | null
          request_id: string
        }
        Update: {
          actor_member_id?: string | null
          club_id?: string
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_approval_events_actor_member_id_fkey"
            columns: ["actor_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_approval_events_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_approval_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "club_approval_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      club_approval_requests: {
        Row: {
          amount: number | null
          club_id: string
          created_at: string
          decided_at: string | null
          description: string
          id: string
          requester_member_id: string
          requester_signature_path: string
          status: string
          topic: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          club_id: string
          created_at?: string
          decided_at?: string | null
          description?: string
          id?: string
          requester_member_id: string
          requester_signature_path: string
          status?: string
          topic: string
        }
        Update: {
          amount?: number | null
          club_id?: string
          created_at?: string
          decided_at?: string | null
          description?: string
          id?: string
          requester_member_id?: string
          requester_signature_path?: string
          status?: string
          topic?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_approval_requests_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_approval_requests_requester_member_id_fkey"
            columns: ["requester_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_association_fee_due_dates: {
        Row: {
          club_id: string
          due_day: number
          due_month: number
          fee_item_id: string
          id: string
          season_year: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          due_day: number
          due_month: number
          fee_item_id: string
          id?: string
          season_year: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          club_id?: string
          due_day?: number
          due_month?: number
          fee_item_id?: string
          id?: string
          season_year?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_association_fee_due_dates_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_association_invoice_lines: {
        Row: {
          amount: number
          basis: string
          created_at: string
          fee_item_id: string | null
          id: string
          invoice_id: string
          label: string
          unit_amount: number
          units: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          basis: string
          created_at?: string
          fee_item_id?: string | null
          id?: string
          invoice_id: string
          label: string
          unit_amount?: number
          units?: number
          updated_at?: string
        }
        Update: {
          amount?: number
          basis?: string
          created_at?: string
          fee_item_id?: string | null
          id?: string
          invoice_id?: string
          label?: string
          unit_amount?: number
          units?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_association_invoice_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "club_association_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      club_association_invoices: {
        Row: {
          association_tenant_id: string
          club_id: string
          created_at: string
          emailed_at: string | null
          emailed_to: string | null
          id: string
          invoice_number: string
          issued_at: string
          notes: string | null
          season_year: number
          status: string
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          association_tenant_id: string
          club_id: string
          created_at?: string
          emailed_at?: string | null
          emailed_to?: string | null
          id?: string
          invoice_number: string
          issued_at?: string
          notes?: string | null
          season_year: number
          status?: string
          total_amount?: number
          updated_at?: string
        }
        Update: {
          association_tenant_id?: string
          club_id?: string
          created_at?: string
          emailed_at?: string | null
          emailed_to?: string | null
          id?: string
          invoice_number?: string
          issued_at?: string
          notes?: string | null
          season_year?: number
          status?: string
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_association_invoices_association_tenant_id_fkey"
            columns: ["association_tenant_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_association_invoices_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_association_payable_batches: {
        Row: {
          bank_account: string | null
          basis: string | null
          club_id: string
          created_at: string
          created_by: string | null
          id: string
          journal_ref_raise: string | null
          journal_ref_settle: string | null
          member_count: number
          national_body_fee_id: string | null
          notes: string | null
          paid_amount: number | null
          paid_at: string | null
          payable_fee_id: string | null
          payment_reference: string | null
          season_label: string
          status: string
          total_amount: number
          unit_amount: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bank_account?: string | null
          basis?: string | null
          club_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          journal_ref_raise?: string | null
          journal_ref_settle?: string | null
          member_count?: number
          national_body_fee_id?: string | null
          notes?: string | null
          paid_amount?: number | null
          paid_at?: string | null
          payable_fee_id?: string | null
          payment_reference?: string | null
          season_label: string
          status?: string
          total_amount?: number
          unit_amount?: number | null
          updated_at?: string
        }
        Update: {
          bank_account?: string | null
          basis?: string | null
          club_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          journal_ref_raise?: string | null
          journal_ref_settle?: string | null
          member_count?: number
          national_body_fee_id?: string | null
          notes?: string | null
          paid_amount?: number | null
          paid_at?: string | null
          payable_fee_id?: string | null
          payment_reference?: string | null
          season_label?: string
          status?: string
          total_amount?: number
          unit_amount?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_association_payable_batches_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_association_payable_batches_payable_fee_id_fkey"
            columns: ["payable_fee_id"]
            isOneToOne: false
            referencedRelation: "club_fees_payable"
            referencedColumns: ["id"]
          },
        ]
      }
      club_association_payable_lines: {
        Row: {
          amount: number
          batch_id: string
          club_member_id: string
          created_at: string
          id: string
          league_number: string | null
          paid: boolean
          paid_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          batch_id: string
          club_member_id: string
          created_at?: string
          id?: string
          league_number?: string | null
          paid?: boolean
          paid_at?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          batch_id?: string
          club_member_id?: string
          created_at?: string
          id?: string
          league_number?: string | null
          paid?: boolean
          paid_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_association_payable_lines_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "club_association_payable_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_association_payable_lines_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_association_payments: {
        Row: {
          amount: number
          association_tenant_id: string
          club_id: string
          created_at: string
          created_by: string | null
          id: string
          method: string
          notes: string | null
          paid_on: string
          proof_path: string | null
          reference: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          season_year: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          association_tenant_id: string
          club_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          method?: string
          notes?: string | null
          paid_on?: string
          proof_path?: string | null
          reference?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          season_year: number
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          association_tenant_id?: string
          club_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          method?: string
          notes?: string | null
          paid_on?: string
          proof_path?: string | null
          reference?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          season_year?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_association_payments_association_tenant_id_fkey"
            columns: ["association_tenant_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_association_payments_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_bank_rules: {
        Row: {
          account: Database["public"]["Enums"]["gl_account"] | null
          club_id: string
          created_at: string
          custom_account_id: string | null
          direction: string
          discard: boolean
          hit_count: number
          id: string
          match_key: string
          member_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account?: Database["public"]["Enums"]["gl_account"] | null
          club_id: string
          created_at?: string
          custom_account_id?: string | null
          direction?: string
          discard?: boolean
          hit_count?: number
          id?: string
          match_key: string
          member_id?: string | null
          updated_at?: string
        }
        Update: {
          account?: Database["public"]["Enums"]["gl_account"] | null
          club_id?: string
          created_at?: string
          custom_account_id?: string | null
          direction?: string
          discard?: boolean
          hit_count?: number
          id?: string
          match_key?: string
          member_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_bank_rules_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_bank_rules_custom_account_id_fkey"
            columns: ["custom_account_id"]
            isOneToOne: false
            referencedRelation: "club_gl_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_bank_rules_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_bank_statements: {
        Row: {
          account: Database["public"]["Enums"]["gl_account"]
          closing_balance: number | null
          club_id: string
          created_at: string
          file_name: string
          id: string
          imported_by: string | null
          is_first_statement: boolean
          opening_balance: number | null
          period_end: string | null
          period_start: string | null
          row_count: number
          source_format: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account?: Database["public"]["Enums"]["gl_account"]
          closing_balance?: number | null
          club_id: string
          created_at?: string
          file_name: string
          id?: string
          imported_by?: string | null
          is_first_statement?: boolean
          opening_balance?: number | null
          period_end?: string | null
          period_start?: string | null
          row_count?: number
          source_format?: string
          updated_at?: string
        }
        Update: {
          account?: Database["public"]["Enums"]["gl_account"]
          closing_balance?: number | null
          club_id?: string
          created_at?: string
          file_name?: string
          id?: string
          imported_by?: string | null
          is_first_statement?: boolean
          opening_balance?: number | null
          period_end?: string | null
          period_start?: string | null
          row_count?: number
          source_format?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_bank_statements_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_bank_transactions: {
        Row: {
          amount: number
          balance: number | null
          club_id: string
          created_at: string
          description: string
          fingerprint: string
          id: string
          journal_ref: string | null
          matched_account: Database["public"]["Enums"]["gl_account"] | null
          matched_custom_account_id: string | null
          matched_member_id: string | null
          notes: string | null
          reference: string | null
          statement_id: string | null
          status: string
          txn_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance?: number | null
          club_id: string
          created_at?: string
          description?: string
          fingerprint: string
          id?: string
          journal_ref?: string | null
          matched_account?: Database["public"]["Enums"]["gl_account"] | null
          matched_custom_account_id?: string | null
          matched_member_id?: string | null
          notes?: string | null
          reference?: string | null
          statement_id?: string | null
          status?: string
          txn_date: string
          updated_at?: string
        }
        Update: {
          amount?: number
          balance?: number | null
          club_id?: string
          created_at?: string
          description?: string
          fingerprint?: string
          id?: string
          journal_ref?: string | null
          matched_account?: Database["public"]["Enums"]["gl_account"] | null
          matched_custom_account_id?: string | null
          matched_member_id?: string | null
          notes?: string | null
          reference?: string | null
          statement_id?: string | null
          status?: string
          txn_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_bank_transactions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_bank_transactions_matched_custom_account_id_fkey"
            columns: ["matched_custom_account_id"]
            isOneToOne: false
            referencedRelation: "club_gl_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_bank_transactions_matched_member_id_fkey"
            columns: ["matched_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_bank_transactions_statement_id_fkey"
            columns: ["statement_id"]
            isOneToOne: false
            referencedRelation: "club_bank_statements"
            referencedColumns: ["id"]
          },
        ]
      }
      club_bar_categories: {
        Row: {
          archived_at: string | null
          club_id: string
          created_at: string
          division: string
          id: string
          label: string
          sort_order: number
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          club_id: string
          created_at?: string
          division?: string
          id?: string
          label: string
          sort_order?: number
          updated_at?: string
          value: string
        }
        Update: {
          archived_at?: string | null
          club_id?: string
          created_at?: string
          division?: string
          id?: string
          label?: string
          sort_order?: number
          updated_at?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_bar_categories_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_bar_divisions: {
        Row: {
          archived_at: string | null
          club_id: string
          created_at: string
          id: string
          key: string
          label: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          club_id: string
          created_at?: string
          id?: string
          key: string
          label: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          club_id?: string
          created_at?: string
          id?: string
          key?: string
          label?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_bar_divisions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_bar_settings: {
        Row: {
          allow_negative_stock: boolean
          bar_allow_member_debit: boolean
          cash_up_enabled: boolean
          club_id: string
          costing_enabled: boolean
          costing_enabled_at: string | null
          costing_enabled_by: string | null
          counter_bookings_enabled: boolean
          created_at: string
          default_open_tab: string
          online_tips_ready: boolean
          open_tab_reminder_email: boolean
          open_tab_reminder_every_days: number
          open_tab_reminder_hour: number
          open_tab_reminder_max: number
          open_tab_reminder_sms: boolean
          open_tab_reminder_whatsapp: boolean
          shop_allow_member_debit: boolean
          staff_normal_opening: string
          staff_payday: number | null
          tips_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_negative_stock?: boolean
          bar_allow_member_debit?: boolean
          cash_up_enabled?: boolean
          club_id: string
          costing_enabled?: boolean
          costing_enabled_at?: string | null
          costing_enabled_by?: string | null
          counter_bookings_enabled?: boolean
          created_at?: string
          default_open_tab?: string
          online_tips_ready?: boolean
          open_tab_reminder_email?: boolean
          open_tab_reminder_every_days?: number
          open_tab_reminder_hour?: number
          open_tab_reminder_max?: number
          open_tab_reminder_sms?: boolean
          open_tab_reminder_whatsapp?: boolean
          shop_allow_member_debit?: boolean
          staff_normal_opening?: string
          staff_payday?: number | null
          tips_enabled?: boolean
          updated_at?: string
        }
        Update: {
          allow_negative_stock?: boolean
          bar_allow_member_debit?: boolean
          cash_up_enabled?: boolean
          club_id?: string
          costing_enabled?: boolean
          costing_enabled_at?: string | null
          costing_enabled_by?: string | null
          counter_bookings_enabled?: boolean
          created_at?: string
          default_open_tab?: string
          online_tips_ready?: boolean
          open_tab_reminder_email?: boolean
          open_tab_reminder_every_days?: number
          open_tab_reminder_hour?: number
          open_tab_reminder_max?: number
          open_tab_reminder_sms?: boolean
          open_tab_reminder_whatsapp?: boolean
          shop_allow_member_debit?: boolean
          staff_normal_opening?: string
          staff_payday?: number | null
          tips_enabled?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_bar_settings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_beta_features: {
        Row: {
          club_id: string
          created_at: string
          enabled_by: string | null
          feature: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          enabled_by?: string | null
          feature: string
        }
        Update: {
          club_id?: string
          created_at?: string
          enabled_by?: string | null
          feature?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_beta_features_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_billing_audit: {
        Row: {
          changed_by: string | null
          changed_by_name: string | null
          club_id: string
          created_at: string
          field: string
          id: string
          new_value: string | null
          old_value: string | null
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          changed_by_name?: string | null
          club_id: string
          created_at?: string
          field: string
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Update: {
          changed_by?: string | null
          changed_by_name?: string | null
          club_id?: string
          created_at?: string
          field?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_billing_audit_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_billing_profiles: {
        Row: {
          address_line1: string | null
          address_line2: string | null
          city: string | null
          club_id: string
          company_name: string | null
          contact_name: string | null
          country: string | null
          created_at: string
          emails: string[]
          id: string
          phone: string | null
          po_number: string | null
          postal_code: string | null
          province: string | null
          updated_at: string
          vat_number: string | null
        }
        ComputedFields: never
        Insert: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          club_id: string
          company_name?: string | null
          contact_name?: string | null
          country?: string | null
          created_at?: string
          emails?: string[]
          id?: string
          phone?: string | null
          po_number?: string | null
          postal_code?: string | null
          province?: string | null
          updated_at?: string
          vat_number?: string | null
        }
        Update: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          club_id?: string
          company_name?: string | null
          contact_name?: string | null
          country?: string | null
          created_at?: string
          emails?: string[]
          id?: string
          phone?: string | null
          po_number?: string | null
          postal_code?: string | null
          province?: string | null
          updated_at?: string
          vat_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_billing_profiles_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_capabilities: {
        Row: {
          capability: string
          club_id: string
          created_at: string
          disabled_at: string | null
          enabled: boolean
          enabled_at: string | null
          enabled_by: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          capability: string
          club_id: string
          created_at?: string
          disabled_at?: string | null
          enabled?: boolean
          enabled_at?: string | null
          enabled_by?: string | null
          id?: string
          updated_at?: string
        }
        Update: {
          capability?: string
          club_id?: string
          created_at?: string
          disabled_at?: string | null
          enabled?: boolean
          enabled_at?: string | null
          enabled_by?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_capabilities_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_champs_entries: {
        Row: {
          champ_id: string
          club_member_id: string
          created_at: string
          group_number: number
          id: string
          order_index: number
          partner_member_id: string | null
          pool_number: number | null
        }
        ComputedFields: never
        Insert: {
          champ_id: string
          club_member_id: string
          created_at?: string
          group_number?: number
          id?: string
          order_index?: number
          partner_member_id?: string | null
          pool_number?: number | null
        }
        Update: {
          champ_id?: string
          club_member_id?: string
          created_at?: string
          group_number?: number
          id?: string
          order_index?: number
          partner_member_id?: string | null
          pool_number?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "club_champs_entries_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_entries_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_entries_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_entries_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_entries_partner_member_id_fkey"
            columns: ["partner_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_champs_matches: {
        Row: {
          bell_ends_at: string | null
          bell_paused_seconds: number | null
          booking_id: string | null
          bracket_position: number | null
          bye_member_id: string | null
          champ_id: string
          court_id: number | null
          created_at: string
          division_id: string | null
          draw_notice_confirmed_at: string | null
          draw_notice_sent_at: string | null
          draw_notice_state: string | null
          draw_notice_wa_pending: boolean
          forfeit_member_id: string | null
          game_scores: string | null
          group_number: number
          handicap_a: number
          handicap_b: number
          handicap_locked: boolean
          id: string
          is_bye: boolean
          leg: string | null
          partner_a_member_id: string | null
          partner_b_member_id: string | null
          placeholder_a: string | null
          placeholder_b: string | null
          play_by: string | null
          player_a_member_id: string | null
          player_b_member_id: string | null
          pool_id: string | null
          pool_number: number | null
          round_id: string | null
          round_number: number
          scheduled_date: string | null
          scheduled_time: string | null
          score: string | null
          section_number: number | null
          side_a_points: number | null
          side_b_points: number | null
          stage: string
          stage_id: string | null
          stage_key: string | null
          stage_label: string | null
          status: string
          updated_at: string
          winner_member_id: string | null
          _champ_row_unlocked: boolean | null
        }
        ComputedFields: "_champ_row_unlocked"
        Insert: {
          bell_ends_at?: string | null
          bell_paused_seconds?: number | null
          booking_id?: string | null
          bracket_position?: number | null
          bye_member_id?: string | null
          champ_id: string
          court_id?: number | null
          created_at?: string
          division_id?: string | null
          draw_notice_confirmed_at?: string | null
          draw_notice_sent_at?: string | null
          draw_notice_state?: string | null
          draw_notice_wa_pending?: boolean
          forfeit_member_id?: string | null
          game_scores?: string | null
          group_number: number
          handicap_a?: number
          handicap_b?: number
          handicap_locked?: boolean
          id?: string
          is_bye?: boolean
          leg?: string | null
          partner_a_member_id?: string | null
          partner_b_member_id?: string | null
          placeholder_a?: string | null
          placeholder_b?: string | null
          play_by?: string | null
          player_a_member_id?: string | null
          player_b_member_id?: string | null
          pool_id?: string | null
          pool_number?: number | null
          round_id?: string | null
          round_number?: number
          scheduled_date?: string | null
          scheduled_time?: string | null
          score?: string | null
          section_number?: number | null
          side_a_points?: number | null
          side_b_points?: number | null
          stage?: string
          stage_id?: string | null
          stage_key?: string | null
          stage_label?: string | null
          status?: string
          updated_at?: string
          winner_member_id?: string | null
        }
        Update: {
          bell_ends_at?: string | null
          bell_paused_seconds?: number | null
          booking_id?: string | null
          bracket_position?: number | null
          bye_member_id?: string | null
          champ_id?: string
          court_id?: number | null
          created_at?: string
          division_id?: string | null
          draw_notice_confirmed_at?: string | null
          draw_notice_sent_at?: string | null
          draw_notice_state?: string | null
          draw_notice_wa_pending?: boolean
          forfeit_member_id?: string | null
          game_scores?: string | null
          group_number?: number
          handicap_a?: number
          handicap_b?: number
          handicap_locked?: boolean
          id?: string
          is_bye?: boolean
          leg?: string | null
          partner_a_member_id?: string | null
          partner_b_member_id?: string | null
          placeholder_a?: string | null
          placeholder_b?: string | null
          play_by?: string | null
          player_a_member_id?: string | null
          player_b_member_id?: string | null
          pool_id?: string | null
          pool_number?: number | null
          round_id?: string | null
          round_number?: number
          scheduled_date?: string | null
          scheduled_time?: string | null
          score?: string | null
          section_number?: number | null
          side_a_points?: number | null
          side_b_points?: number | null
          stage?: string
          stage_id?: string | null
          stage_key?: string | null
          stage_label?: string | null
          status?: string
          updated_at?: string
          winner_member_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_champs_matches_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_division_id_fkey"
            columns: ["division_id"]
            isOneToOne: false
            referencedRelation: "tournament_divisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_forfeit_member_id_fkey"
            columns: ["forfeit_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_partner_a_member_id_fkey"
            columns: ["partner_a_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_partner_b_member_id_fkey"
            columns: ["partner_b_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_player_a_member_id_fkey"
            columns: ["player_a_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_player_b_member_id_fkey"
            columns: ["player_b_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_pool_id_fkey"
            columns: ["pool_id"]
            isOneToOne: false
            referencedRelation: "tournament_pools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "club_champs_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "tournament_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_matches_winner_member_id_fkey"
            columns: ["winner_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_champs_registrations: {
        Row: {
          champ_id: string
          club_member_id: string
          confirmation_source: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          covered_events: NonNullable<Json>
          created_at: string
          declined_at: string | null
          division_choices: number[]
          division_partners: Json | null
          entered_by_member_id: string | null
          fee_paid_cents: number
          fee_payment_id: string | null
          fee_settled_via: string | null
          fee_settled_via_at: string | null
          fee_status: string
          id: string
          invite_revoked_at: string | null
          invite_token: string | null
          invite_token_created_at: string | null
          invite_viewed_at: string | null
          invited_at: string | null
          invited_by_admin: boolean
          paid_at: string | null
          paid_by_member_id: string | null
          partner_confirmed: boolean
          partner_member_id: string | null
          payment_ref: string | null
          proof_uploaded_at: string | null
          proof_uploaded_by: string | null
          proof_url: string | null
          registration_source: string | null
          registration_status: string
          status: string
          unavailable_date: string | null
          unavailable_from: string | null
          unavailable_set_at: string | null
          unavailable_to: string | null
          updated_at: string
          whatsapp_group_opt_in: boolean
          withdrawn_keep_position: boolean
          withdrawn_reason: string | null
        }
        ComputedFields: never
        Insert: {
          champ_id: string
          club_member_id: string
          confirmation_source?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          covered_events?: NonNullable<Json>
          created_at?: string
          declined_at?: string | null
          division_choices?: number[]
          division_partners?: Json | null
          entered_by_member_id?: string | null
          fee_paid_cents?: number
          fee_payment_id?: string | null
          fee_settled_via?: string | null
          fee_settled_via_at?: string | null
          fee_status?: string
          id?: string
          invite_revoked_at?: string | null
          invite_token?: string | null
          invite_token_created_at?: string | null
          invite_viewed_at?: string | null
          invited_at?: string | null
          invited_by_admin?: boolean
          paid_at?: string | null
          paid_by_member_id?: string | null
          partner_confirmed?: boolean
          partner_member_id?: string | null
          payment_ref?: string | null
          proof_uploaded_at?: string | null
          proof_uploaded_by?: string | null
          proof_url?: string | null
          registration_source?: string | null
          registration_status?: string
          status?: string
          unavailable_date?: string | null
          unavailable_from?: string | null
          unavailable_set_at?: string | null
          unavailable_to?: string | null
          updated_at?: string
          whatsapp_group_opt_in?: boolean
          withdrawn_keep_position?: boolean
          withdrawn_reason?: string | null
        }
        Update: {
          champ_id?: string
          club_member_id?: string
          confirmation_source?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          covered_events?: NonNullable<Json>
          created_at?: string
          declined_at?: string | null
          division_choices?: number[]
          division_partners?: Json | null
          entered_by_member_id?: string | null
          fee_paid_cents?: number
          fee_payment_id?: string | null
          fee_settled_via?: string | null
          fee_settled_via_at?: string | null
          fee_status?: string
          id?: string
          invite_revoked_at?: string | null
          invite_token?: string | null
          invite_token_created_at?: string | null
          invite_viewed_at?: string | null
          invited_at?: string | null
          invited_by_admin?: boolean
          paid_at?: string | null
          paid_by_member_id?: string | null
          partner_confirmed?: boolean
          partner_member_id?: string | null
          payment_ref?: string | null
          proof_uploaded_at?: string | null
          proof_uploaded_by?: string | null
          proof_url?: string | null
          registration_source?: string | null
          registration_status?: string
          status?: string
          unavailable_date?: string | null
          unavailable_from?: string | null
          unavailable_set_at?: string | null
          unavailable_to?: string | null
          updated_at?: string
          whatsapp_group_opt_in?: boolean
          withdrawn_keep_position?: boolean
          withdrawn_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_champs_registrations_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_registrations_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_registrations_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_registrations_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_registrations_fee_payment_id_fkey"
            columns: ["fee_payment_id"]
            isOneToOne: false
            referencedRelation: "club_member_fee_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_registrations_paid_by_member_id_fkey"
            columns: ["paid_by_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_registrations_partner_member_id_fkey"
            columns: ["partner_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_champs_rounds: {
        Row: {
          champ_id: string
          created_at: string
          division_id: string | null
          field_size: number | null
          generated_at: string | null
          generated_by: string | null
          group_number: number
          id: string
          label: string | null
          notes: string | null
          play_by: string | null
          round_number: number
          round_type: string
          scheduling_mode: string
          scope: string | null
          section_number: number
          stage_id: string | null
          stage_key: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          champ_id: string
          created_at?: string
          division_id?: string | null
          field_size?: number | null
          generated_at?: string | null
          generated_by?: string | null
          group_number?: number
          id?: string
          label?: string | null
          notes?: string | null
          play_by?: string | null
          round_number: number
          round_type?: string
          scheduling_mode?: string
          scope?: string | null
          section_number?: number
          stage_id?: string | null
          stage_key?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          champ_id?: string
          created_at?: string
          division_id?: string | null
          field_size?: number | null
          generated_at?: string | null
          generated_by?: string | null
          group_number?: number
          id?: string
          label?: string | null
          notes?: string | null
          play_by?: string | null
          round_number?: number
          round_type?: string
          scheduling_mode?: string
          scope?: string | null
          section_number?: number
          stage_id?: string | null
          stage_key?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_champs_rounds_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_rounds_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_rounds_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_rounds_division_id_fkey"
            columns: ["division_id"]
            isOneToOne: false
            referencedRelation: "tournament_divisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_rounds_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "tournament_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      club_claim_requests: {
        Row: {
          claimed_role: string
          club_id: string
          created_at: string
          id: string
          note: string | null
          requester_email: string | null
          requester_name: string
          requester_phone: string | null
          requester_user_id: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          claimed_role?: string
          club_id: string
          created_at?: string
          id?: string
          note?: string | null
          requester_email?: string | null
          requester_name?: string
          requester_phone?: string | null
          requester_user_id: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          claimed_role?: string
          club_id?: string
          created_at?: string
          id?: string
          note?: string | null
          requester_email?: string | null
          requester_name?: string
          requester_phone?: string | null
          requester_user_id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_claim_requests_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_constitution_summaries: {
        Row: {
          clauses: NonNullable<Json>
          club_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          document_id: string
          error: string | null
          extracted_at: string | null
          financial_year_end_month: number | null
          financial_year_end_text: string | null
          id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          clauses?: NonNullable<Json>
          club_id: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          document_id: string
          error?: string | null
          extracted_at?: string | null
          financial_year_end_month?: number | null
          financial_year_end_text?: string | null
          id?: string
          status?: string
          updated_at?: string
        }
        Update: {
          clauses?: NonNullable<Json>
          club_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          document_id?: string
          error?: string | null
          extracted_at?: string | null
          financial_year_end_month?: number | null
          financial_year_end_text?: string | null
          id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_constitution_summaries_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_constitution_summaries_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: true
            referencedRelation: "club_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      club_control_notices: {
        Row: {
          club_id: string
          expires_at: string
          message: string
          stop_bookings: boolean
        }
        ComputedFields: never
        Insert: {
          club_id: string
          expires_at: string
          message: string
          stop_bookings?: boolean
        }
        Update: {
          club_id?: string
          expires_at?: string
          message?: string
          stop_bookings?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "club_control_notices_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_data_bundles: {
        Row: {
          archived_at: string | null
          baseline_bytes: number
          club_id: string
          cost: number | null
          created_at: string
          id: string
          is_active: boolean
          notes: string | null
          purchased_at: string
          size_mb: number
          updated_at: string
          used_bytes: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          baseline_bytes?: number
          club_id: string
          cost?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          notes?: string | null
          purchased_at?: string
          size_mb: number
          updated_at?: string
          used_bytes?: number
        }
        Update: {
          archived_at?: string | null
          baseline_bytes?: number
          club_id?: string
          cost?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          notes?: string | null
          purchased_at?: string
          size_mb?: number
          updated_at?: string
          used_bytes?: number
        }
        Relationships: [
          {
            foreignKeyName: "club_data_bundles_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_devices: {
        Row: {
          auto_off_minutes: number | null
          auto_unlock_enabled: boolean
          auto_unlock_seconds: number
          ble_mac: string | null
          button_near_door_only: boolean
          category: string
          club_id: string
          control_mode: string
          created_at: string
          created_by: string | null
          dashboard_role_ids: string[]
          enabled: boolean
          geofence_enabled: boolean
          geofence_latitude: number | null
          geofence_longitude: number | null
          geofence_radius_m: number
          icon: string | null
          id: string
          last_error: string | null
          last_state: boolean | null
          last_state_at: string | null
          location: string | null
          min_age: number | null
          name: string
          notes: string | null
          output_inverted: boolean
          provider: string
          pulse_ms: number
          schedule_days: number[]
          schedule_enabled: boolean
          schedule_last_checked_at: string | null
          schedule_last_off_key: string | null
          schedule_last_on_key: string | null
          schedule_off_time: string | null
          schedule_on_time: string | null
          schedule_timezone: string
          shelly_channel: number
          shelly_device_id: string | null
          show_on_dashboard: boolean
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_off_minutes?: number | null
          auto_unlock_enabled?: boolean
          auto_unlock_seconds?: number
          ble_mac?: string | null
          button_near_door_only?: boolean
          category: string
          club_id: string
          control_mode?: string
          created_at?: string
          created_by?: string | null
          dashboard_role_ids?: string[]
          enabled?: boolean
          geofence_enabled?: boolean
          geofence_latitude?: number | null
          geofence_longitude?: number | null
          geofence_radius_m?: number
          icon?: string | null
          id?: string
          last_error?: string | null
          last_state?: boolean | null
          last_state_at?: string | null
          location?: string | null
          min_age?: number | null
          name: string
          notes?: string | null
          output_inverted?: boolean
          provider?: string
          pulse_ms?: number
          schedule_days?: number[]
          schedule_enabled?: boolean
          schedule_last_checked_at?: string | null
          schedule_last_off_key?: string | null
          schedule_last_on_key?: string | null
          schedule_off_time?: string | null
          schedule_on_time?: string | null
          schedule_timezone?: string
          shelly_channel?: number
          shelly_device_id?: string | null
          show_on_dashboard?: boolean
          sort_order?: number
          updated_at?: string
        }
        Update: {
          auto_off_minutes?: number | null
          auto_unlock_enabled?: boolean
          auto_unlock_seconds?: number
          ble_mac?: string | null
          button_near_door_only?: boolean
          category?: string
          club_id?: string
          control_mode?: string
          created_at?: string
          created_by?: string | null
          dashboard_role_ids?: string[]
          enabled?: boolean
          geofence_enabled?: boolean
          geofence_latitude?: number | null
          geofence_longitude?: number | null
          geofence_radius_m?: number
          icon?: string | null
          id?: string
          last_error?: string | null
          last_state?: boolean | null
          last_state_at?: string | null
          location?: string | null
          min_age?: number | null
          name?: string
          notes?: string | null
          output_inverted?: boolean
          provider?: string
          pulse_ms?: number
          schedule_days?: number[]
          schedule_enabled?: boolean
          schedule_last_checked_at?: string | null
          schedule_last_off_key?: string | null
          schedule_last_on_key?: string | null
          schedule_off_time?: string | null
          schedule_on_time?: string | null
          schedule_timezone?: string
          shelly_channel?: number
          shelly_device_id?: string | null
          show_on_dashboard?: boolean
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_devices_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_document_categories: {
        Row: {
          club_id: string
          created_at: string
          created_by: string | null
          id: string
          members_visible: boolean
          name: string
          sort_order: number
          standard_key: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          members_visible?: boolean
          name: string
          sort_order?: number
          standard_key?: string | null
          updated_at?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          members_visible?: boolean
          name?: string
          sort_order?: number
          standard_key?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_document_categories_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_documents: {
        Row: {
          category_id: string
          club_id: string
          created_at: string
          described_at: string | null
          description: string | null
          description_source: string | null
          document_date: string | null
          file_name: string
          file_path: string
          id: string
          members_visible: boolean
          mime_type: string | null
          size_bytes: number | null
          source_ref: string | null
          title: string
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          category_id: string
          club_id: string
          created_at?: string
          described_at?: string | null
          description?: string | null
          description_source?: string | null
          document_date?: string | null
          file_name?: string
          file_path: string
          id?: string
          members_visible?: boolean
          mime_type?: string | null
          size_bytes?: number | null
          source_ref?: string | null
          title: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          category_id?: string
          club_id?: string
          created_at?: string
          described_at?: string | null
          description?: string | null
          description_source?: string | null
          document_date?: string | null
          file_name?: string
          file_path?: string
          id?: string
          members_visible?: boolean
          mime_type?: string | null
          size_bytes?: number | null
          source_ref?: string | null
          title?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_documents_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "club_document_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_documents_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_email_campaign_recipients: {
        Row: {
          campaign_id: string
          club_member_id: string | null
          created_at: string
          email: string
          error_message: string | null
          id: string
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          club_member_id?: string | null
          created_at?: string
          email: string
          error_message?: string | null
          id?: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          campaign_id?: string
          club_member_id?: string | null
          created_at?: string
          email?: string
          error_message?: string | null
          id?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_email_campaign_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "club_email_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      club_email_campaigns: {
        Row: {
          audience_league_id: string | null
          audience_member_ids: string[] | null
          audience_type: string
          body_html: string
          club_id: string
          created_at: string
          created_by: string | null
          failed_count: number
          id: string
          name: string
          sent_at: string | null
          sent_count: number
          status: string
          subject: string
          template_id: string | null
          total_recipients: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience_league_id?: string | null
          audience_member_ids?: string[] | null
          audience_type: string
          body_html: string
          club_id: string
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          name?: string
          sent_at?: string | null
          sent_count?: number
          status?: string
          subject: string
          template_id?: string | null
          total_recipients?: number
          updated_at?: string
        }
        Update: {
          audience_league_id?: string | null
          audience_member_ids?: string[] | null
          audience_type?: string
          body_html?: string
          club_id?: string
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          name?: string
          sent_at?: string | null
          sent_count?: number
          status?: string
          subject?: string
          template_id?: string | null
          total_recipients?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_email_campaigns_audience_league_id_fkey"
            columns: ["audience_league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_email_campaigns_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_email_campaigns_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "club_email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      club_email_templates: {
        Row: {
          body_html: string
          club_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body_html?: string
          club_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          subject?: string
          updated_at?: string
        }
        Update: {
          body_html?: string
          club_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_email_templates_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_event_courts: {
        Row: {
          court_id: number
          event_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          court_id: number
          event_id: string
          id?: string
        }
        Update: {
          court_id?: number
          event_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_event_courts_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_courts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id"]
          },
        ]
      }
      club_event_guest_rsvps: {
        Row: {
          created_at: string
          guest_id: string
          id: string
          instance_id: string
          invited_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guest_id: string
          id?: string
          instance_id: string
          invited_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          guest_id?: string
          id?: string
          instance_id?: string
          invited_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_event_guest_rsvps_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "club_event_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_guest_rsvps_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "club_event_instances"
            referencedColumns: ["id"]
          },
        ]
      }
      club_event_guests: {
        Row: {
          added_by: string | null
          club_id: string
          created_at: string
          event_id: string
          guest_member_id: string
          guest_name: string
          home_club_name: string
          id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          club_id: string
          created_at?: string
          event_id: string
          guest_member_id: string
          guest_name: string
          home_club_name: string
          id?: string
        }
        Update: {
          added_by?: string | null
          club_id?: string
          created_at?: string
          event_id?: string
          guest_member_id?: string
          guest_name?: string
          home_club_name?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_event_guests_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_guests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_guests_guest_member_id_fkey"
            columns: ["guest_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_event_instance_rsvps: {
        Row: {
          club_member_id: string
          created_at: string
          id: string
          instance_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_member_id: string
          created_at?: string
          id?: string
          instance_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          club_member_id?: string
          created_at?: string
          id?: string
          instance_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_event_instance_rsvps_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_instance_rsvps_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "club_event_instances"
            referencedColumns: ["id"]
          },
        ]
      }
      club_event_instances: {
        Row: {
          attendance_notice_sent_at: string | null
          created_at: string
          event_id: string
          id: string
          instance_date: string
          light_fee_total: number
          status: string
        }
        ComputedFields: never
        Insert: {
          attendance_notice_sent_at?: string | null
          created_at?: string
          event_id: string
          id?: string
          instance_date: string
          light_fee_total?: number
          status?: string
        }
        Update: {
          attendance_notice_sent_at?: string | null
          created_at?: string
          event_id?: string
          id?: string
          instance_date?: string
          light_fee_total?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_event_instances_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id"]
          },
        ]
      }
      club_event_light_guest_shares: {
        Row: {
          amount: number
          charged_to_member_id: string
          club_id: string
          created_at: string
          event_id: string
          guest_id: string | null
          guest_name: string
          home_club_name: string
          id: string
          instance_id: string
          occurrence_date: string
          settlement_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          charged_to_member_id: string
          club_id: string
          created_at?: string
          event_id: string
          guest_id?: string | null
          guest_name: string
          home_club_name: string
          id?: string
          instance_id: string
          occurrence_date: string
          settlement_id: string
        }
        Update: {
          amount?: number
          charged_to_member_id?: string
          club_id?: string
          created_at?: string
          event_id?: string
          guest_id?: string | null
          guest_name?: string
          home_club_name?: string
          id?: string
          instance_id?: string
          occurrence_date?: string
          settlement_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_event_light_guest_shares_charged_to_member_id_fkey"
            columns: ["charged_to_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_light_guest_shares_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_light_guest_shares_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_light_guest_shares_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "club_event_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_light_guest_shares_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "club_event_instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_light_guest_shares_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "club_event_light_settlements"
            referencedColumns: ["id"]
          },
        ]
      }
      club_event_light_settlements: {
        Row: {
          attended_member_ids: string[]
          club_id: string
          event_id: string
          id: string
          instance_id: string
          occurrence_date: string
          organiser_paid: boolean
          payer_member_ids: string[]
          settled_at: string
          settled_by: string | null
          total: number
        }
        ComputedFields: never
        Insert: {
          attended_member_ids?: string[]
          club_id: string
          event_id: string
          id?: string
          instance_id: string
          occurrence_date: string
          organiser_paid?: boolean
          payer_member_ids?: string[]
          settled_at?: string
          settled_by?: string | null
          total?: number
        }
        Update: {
          attended_member_ids?: string[]
          club_id?: string
          event_id?: string
          id?: string
          instance_id?: string
          occurrence_date?: string
          organiser_paid?: boolean
          payer_member_ids?: string[]
          settled_at?: string
          settled_by?: string | null
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "club_event_light_settlements_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_light_settlements_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_light_settlements_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: true
            referencedRelation: "club_event_instances"
            referencedColumns: ["id"]
          },
        ]
      }
      club_event_rsvps: {
        Row: {
          club_member_id: string
          created_at: string
          event_id: string
          id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_member_id: string
          created_at?: string
          event_id: string
          id?: string
          status?: string
          updated_at?: string
        }
        Update: {
          club_member_id?: string
          created_at?: string
          event_id?: string
          id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_event_rsvps_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_rsvps_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id"]
          },
        ]
      }
      club_events: {
        Row: {
          allow_self_join: boolean
          attendance_reminder_enabled: boolean
          booked_by_member_id: string | null
          club_id: string
          created_at: string
          created_by: string
          creator_shares_light_fees: boolean
          day_of_week: number
          description: string | null
          end_time: string
          event_type: string
          id: string
          invite_scope: string
          invite_scope_id: string | null
          is_club_booking: boolean
          light_fee_split: string
          lights_auto_on: boolean
          notify_email: boolean
          notify_push: boolean
          notify_whatsapp: boolean
          num_instances: number
          recurrence: string
          reminder_hours: number
          start_date: string
          start_time: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_self_join?: boolean
          attendance_reminder_enabled?: boolean
          booked_by_member_id?: string | null
          club_id: string
          created_at?: string
          created_by: string
          creator_shares_light_fees?: boolean
          day_of_week: number
          description?: string | null
          end_time: string
          event_type?: string
          id?: string
          invite_scope?: string
          invite_scope_id?: string | null
          is_club_booking?: boolean
          light_fee_split?: string
          lights_auto_on?: boolean
          notify_email?: boolean
          notify_push?: boolean
          notify_whatsapp?: boolean
          num_instances?: number
          recurrence?: string
          reminder_hours?: number
          start_date?: string
          start_time: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          allow_self_join?: boolean
          attendance_reminder_enabled?: boolean
          booked_by_member_id?: string | null
          club_id?: string
          created_at?: string
          created_by?: string
          creator_shares_light_fees?: boolean
          day_of_week?: number
          description?: string | null
          end_time?: string
          event_type?: string
          id?: string
          invite_scope?: string
          invite_scope_id?: string | null
          is_club_booking?: boolean
          light_fee_split?: string
          lights_auto_on?: boolean
          notify_email?: boolean
          notify_push?: boolean
          notify_whatsapp?: boolean
          num_instances?: number
          recurrence?: string
          reminder_hours?: number
          start_date?: string
          start_time?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_events_booked_by_member_id_fkey"
            columns: ["booked_by_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_events_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_family_groups: {
        Row: {
          club_id: string
          created_at: string
          id: string
          primary_member_id: string
          season_year: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          primary_member_id: string
          season_year?: number
          status?: string
          updated_at?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          primary_member_id?: string
          season_year?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_family_groups_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_family_groups_primary_member_id_fkey"
            columns: ["primary_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_family_members: {
        Row: {
          accepted_at: string | null
          approval_status: string
          approved_at: string | null
          approved_by: string | null
          club_member_id: string
          confirmed_at: string | null
          created_at: string
          family_group_id: string
          id: string
          invited_at: string
          is_new_member: boolean
          pending_change_status: string
          pending_standard_category_id: string | null
          relationship: string | null
          removed_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          club_member_id: string
          confirmed_at?: string | null
          created_at?: string
          family_group_id: string
          id?: string
          invited_at?: string
          is_new_member?: boolean
          pending_change_status?: string
          pending_standard_category_id?: string | null
          relationship?: string | null
          removed_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          club_member_id?: string
          confirmed_at?: string | null
          created_at?: string
          family_group_id?: string
          id?: string
          invited_at?: string
          is_new_member?: boolean
          pending_change_status?: string
          pending_standard_category_id?: string | null
          relationship?: string | null
          removed_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_family_members_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_family_members_family_group_id_fkey"
            columns: ["family_group_id"]
            isOneToOne: false
            referencedRelation: "club_family_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_family_members_pending_standard_category_id_fkey"
            columns: ["pending_standard_category_id"]
            isOneToOne: false
            referencedRelation: "member_fee_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      club_fee_age_move_ignores: {
        Row: {
          club_id: string
          club_member_id: string
          from_category_id: string
          ignored_at: string
          ignored_by: string | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          from_category_id: string
          ignored_at?: string
          ignored_by?: string | null
        }
        Update: {
          club_id?: string
          club_member_id?: string
          from_category_id?: string
          ignored_at?: string
          ignored_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_fee_age_move_ignores_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_fee_age_move_ignores_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: true
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_fee_rate_history: {
        Row: {
          amount: number | null
          change_kind: string
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          club_id: string
          fee_id: string
          fee_kind: string | null
          fee_name: string | null
          fee_source: string
          id: string
          previous_amount: number | null
          season_year: number
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          change_kind: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          club_id: string
          fee_id: string
          fee_kind?: string | null
          fee_name?: string | null
          fee_source: string
          id?: string
          previous_amount?: number | null
          season_year: number
        }
        Update: {
          amount?: number | null
          change_kind?: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          club_id?: string
          fee_id?: string
          fee_kind?: string | null
          fee_name?: string | null
          fee_source?: string
          id?: string
          previous_amount?: number | null
          season_year?: number
        }
        Relationships: []
      }
      club_fees_payable: {
        Row: {
          active: boolean
          amount: number
          basis: string
          club_id: string
          created_at: string
          due_day: number
          due_month: number
          id: string
          notes: string | null
          payee_name: string
          payee_ref_id: string | null
          payee_type: string
          season_year: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount?: number
          basis?: string
          club_id: string
          created_at?: string
          due_day?: number
          due_month?: number
          id?: string
          notes?: string | null
          payee_name: string
          payee_ref_id?: string | null
          payee_type: string
          season_year?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount?: number
          basis?: string
          club_id?: string
          created_at?: string
          due_day?: number
          due_month?: number
          id?: string
          notes?: string | null
          payee_name?: string
          payee_ref_id?: string | null
          payee_type?: string
          season_year?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_fees_payable_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_gateway_payout_settings: {
        Row: {
          club_id: string
          fee_per_payout: number
          payouts_per_month: number
          provider: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          fee_per_payout?: number
          payouts_per_month?: number
          provider: string
          updated_at?: string
        }
        Update: {
          club_id?: string
          fee_per_payout?: number
          payouts_per_month?: number
          provider?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_gateway_payout_settings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_gl_accounts: {
        Row: {
          base_account: Database["public"]["Enums"]["gl_account"] | null
          category: string
          club_id: string
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          reporting_category: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_account?: Database["public"]["Enums"]["gl_account"] | null
          category: string
          club_id: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          reporting_category?: string | null
          updated_at?: string
        }
        Update: {
          base_account?: Database["public"]["Enums"]["gl_account"] | null
          category?: string
          club_id?: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          reporting_category?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_gl_accounts_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_iot_alert_settings: {
        Row: {
          club_id: string
          enabled: boolean
          grace_minutes: number
          notify_email: boolean
          notify_sms: boolean
          notify_whatsapp: boolean
          recipient_member_ids: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          enabled?: boolean
          grace_minutes?: number
          notify_email?: boolean
          notify_sms?: boolean
          notify_whatsapp?: boolean
          recipient_member_ids?: string[]
          updated_at?: string
        }
        Update: {
          club_id?: string
          enabled?: boolean
          grace_minutes?: number
          notify_email?: boolean
          notify_sms?: boolean
          notify_whatsapp?: boolean
          recipient_member_ids?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_iot_alert_settings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_iot_device_health: {
        Row: {
          alert_sent_at: string | null
          club_id: string
          device_id: string
          label: string | null
          last_checked_at: string | null
          last_online_at: string | null
          offline_since: string | null
          online: boolean | null
        }
        ComputedFields: never
        Insert: {
          alert_sent_at?: string | null
          club_id: string
          device_id: string
          label?: string | null
          last_checked_at?: string | null
          last_online_at?: string | null
          offline_since?: string | null
          online?: boolean | null
        }
        Update: {
          alert_sent_at?: string | null
          club_id?: string
          device_id?: string
          label?: string | null
          last_checked_at?: string | null
          last_online_at?: string | null
          offline_since?: string | null
          online?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "club_iot_device_health_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_journal_attachments: {
        Row: {
          club_id: string
          created_at: string
          file_name: string
          id: string
          journal_ref: string
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          file_name: string
          id?: string
          journal_ref: string
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          club_id?: string
          created_at?: string
          file_name?: string
          id?: string
          journal_ref?: string
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_journal_attachments_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_journal_entries: {
        Row: {
          account: Database["public"]["Enums"]["gl_account"]
          club_id: string
          club_member_id: string | null
          created_at: string
          created_by: string | null
          credit: number
          custom_account_id: string | null
          debit: number
          description: string
          fee_payment_id: string | null
          id: string
          journal_ref: string
          reverses_journal_ref: string | null
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          account: Database["public"]["Enums"]["gl_account"]
          club_id: string
          club_member_id?: string | null
          created_at?: string
          created_by?: string | null
          credit?: number
          custom_account_id?: string | null
          debit?: number
          description: string
          fee_payment_id?: string | null
          id?: string
          journal_ref?: string
          reverses_journal_ref?: string | null
          transaction_id?: string | null
        }
        Update: {
          account?: Database["public"]["Enums"]["gl_account"]
          club_id?: string
          club_member_id?: string | null
          created_at?: string
          created_by?: string | null
          credit?: number
          custom_account_id?: string | null
          debit?: number
          description?: string
          fee_payment_id?: string | null
          id?: string
          journal_ref?: string
          reverses_journal_ref?: string | null
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_journal_entries_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_journal_entries_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_journal_entries_custom_account_id_fkey"
            columns: ["custom_account_id"]
            isOneToOne: false
            referencedRelation: "club_gl_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_journal_entries_fee_payment_id_fkey"
            columns: ["fee_payment_id"]
            isOneToOne: false
            referencedRelation: "club_member_fee_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_journal_entries_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "member_credit_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      club_journal_entry_changes: {
        Row: {
          action: string
          actor_user_id: string | null
          changed_at: string
          club_id: string
          club_member_id: string | null
          entry_id: string
          id: string
          journal_ref: string | null
          new_row: Json | null
          note: string | null
          old_row: NonNullable<Json>
          source: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          changed_at?: string
          club_id: string
          club_member_id?: string | null
          entry_id: string
          id?: string
          journal_ref?: string | null
          new_row?: Json | null
          note?: string | null
          old_row: NonNullable<Json>
          source?: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          changed_at?: string
          club_id?: string
          club_member_id?: string | null
          entry_id?: string
          id?: string
          journal_ref?: string | null
          new_row?: Json | null
          note?: string | null
          old_row?: NonNullable<Json>
          source?: string
        }
        Relationships: []
      }
      club_meeting_events: {
        Row: {
          actor_user_id: string | null
          club_id: string
          created_at: string
          id: string
          kind: string
          meeting_id: string | null
          minutes_id: string | null
          note: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          club_id: string
          created_at?: string
          id?: string
          kind: string
          meeting_id?: string | null
          minutes_id?: string | null
          note?: string | null
        }
        Update: {
          actor_user_id?: string | null
          club_id?: string
          created_at?: string
          id?: string
          kind?: string
          meeting_id?: string | null
          minutes_id?: string | null
          note?: string | null
        }
        Relationships: []
      }
      club_meeting_minutes: {
        Row: {
          agm_ballot_id: string | null
          approved_on: string | null
          club_id: string
          content: NonNullable<Json>
          created_at: string
          created_by: string | null
          document_id: string | null
          draft_circulated_at: string | null
          id: string
          meeting_id: string | null
          members_visible: boolean
          signature_path: string | null
          signed_at: string | null
          signed_by_member_id: string | null
          signed_name: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agm_ballot_id?: string | null
          approved_on?: string | null
          club_id: string
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          draft_circulated_at?: string | null
          id?: string
          meeting_id?: string | null
          members_visible?: boolean
          signature_path?: string | null
          signed_at?: string | null
          signed_by_member_id?: string | null
          signed_name?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          agm_ballot_id?: string | null
          approved_on?: string | null
          club_id?: string
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          draft_circulated_at?: string | null
          id?: string
          meeting_id?: string | null
          members_visible?: boolean
          signature_path?: string | null
          signed_at?: string | null
          signed_by_member_id?: string | null
          signed_name?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_meeting_minutes_agm_ballot_id_fkey"
            columns: ["agm_ballot_id"]
            isOneToOne: true
            referencedRelation: "agm_ballots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_meeting_minutes_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_meeting_minutes_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: true
            referencedRelation: "club_meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      club_meeting_recordings: {
        Row: {
          agenda_item_id: string | null
          club_id: string
          created_at: string
          created_by: string | null
          draft: Json | null
          error: string | null
          file_name: string
          id: string
          mime_type: string | null
          minutes_id: string
          path: string
          processed_at: string | null
          size_bytes: number | null
          status: string
          transcript: string | null
        }
        ComputedFields: never
        Insert: {
          agenda_item_id?: string | null
          club_id: string
          created_at?: string
          created_by?: string | null
          draft?: Json | null
          error?: string | null
          file_name?: string
          id?: string
          mime_type?: string | null
          minutes_id: string
          path: string
          processed_at?: string | null
          size_bytes?: number | null
          status?: string
          transcript?: string | null
        }
        Update: {
          agenda_item_id?: string | null
          club_id?: string
          created_at?: string
          created_by?: string | null
          draft?: Json | null
          error?: string | null
          file_name?: string
          id?: string
          mime_type?: string | null
          minutes_id?: string
          path?: string
          processed_at?: string | null
          size_bytes?: number | null
          status?: string
          transcript?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_meeting_recordings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_meeting_recordings_minutes_id_fkey"
            columns: ["minutes_id"]
            isOneToOne: false
            referencedRelation: "club_meeting_minutes"
            referencedColumns: ["id"]
          },
        ]
      }
      club_meetings: {
        Row: {
          agenda: NonNullable<Json>
          agenda_finalized_at: string | null
          agenda_finalized_by: string | null
          club_id: string
          created_at: string
          created_by: string | null
          documents: NonNullable<Json>
          id: string
          kind: string
          meeting_at: string | null
          title: string
          updated_at: string
          venue: string
        }
        ComputedFields: never
        Insert: {
          agenda?: NonNullable<Json>
          agenda_finalized_at?: string | null
          agenda_finalized_by?: string | null
          club_id: string
          created_at?: string
          created_by?: string | null
          documents?: NonNullable<Json>
          id?: string
          kind?: string
          meeting_at?: string | null
          title: string
          updated_at?: string
          venue?: string
        }
        Update: {
          agenda?: NonNullable<Json>
          agenda_finalized_at?: string | null
          agenda_finalized_by?: string | null
          club_id?: string
          created_at?: string
          created_by?: string | null
          documents?: NonNullable<Json>
          id?: string
          kind?: string
          meeting_at?: string | null
          title?: string
          updated_at?: string
          venue?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_meetings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_member_credit_defaults: {
        Row: {
          amount: number
          club_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          club_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          club_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_member_credit_defaults_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_member_fee_payments: {
        Row: {
          amount: number
          auto_seeded: boolean
          champ_charge_key: string | null
          champ_registration_id: string | null
          club_member_id: string
          created_at: string
          family_group_id: string | null
          fee_label: string
          fee_type: string
          id: string
          invoice_batch_id: string | null
          invoice_due_date: string | null
          invoice_email_sent_at: string | null
          invoice_email_status: string | null
          invoice_issued_at: string | null
          invoice_number: string | null
          invoice_renewal_date: string | null
          invoice_send_date: string | null
          is_pass_through: boolean
          linked_fee_payment_id: string | null
          paid: boolean
          paid_at: string | null
          paid_by_member_id: string | null
          recurring_rate_applied_at: string | null
          season_year: number
          settled_from_wallet: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          auto_seeded?: boolean
          champ_charge_key?: string | null
          champ_registration_id?: string | null
          club_member_id: string
          created_at?: string
          family_group_id?: string | null
          fee_label: string
          fee_type: string
          id?: string
          invoice_batch_id?: string | null
          invoice_due_date?: string | null
          invoice_email_sent_at?: string | null
          invoice_email_status?: string | null
          invoice_issued_at?: string | null
          invoice_number?: string | null
          invoice_renewal_date?: string | null
          invoice_send_date?: string | null
          is_pass_through?: boolean
          linked_fee_payment_id?: string | null
          paid?: boolean
          paid_at?: string | null
          paid_by_member_id?: string | null
          recurring_rate_applied_at?: string | null
          season_year?: number
          settled_from_wallet?: boolean
          updated_at?: string
        }
        Update: {
          amount?: number
          auto_seeded?: boolean
          champ_charge_key?: string | null
          champ_registration_id?: string | null
          club_member_id?: string
          created_at?: string
          family_group_id?: string | null
          fee_label?: string
          fee_type?: string
          id?: string
          invoice_batch_id?: string | null
          invoice_due_date?: string | null
          invoice_email_sent_at?: string | null
          invoice_email_status?: string | null
          invoice_issued_at?: string | null
          invoice_number?: string | null
          invoice_renewal_date?: string | null
          invoice_send_date?: string | null
          is_pass_through?: boolean
          linked_fee_payment_id?: string | null
          paid?: boolean
          paid_at?: string | null
          paid_by_member_id?: string | null
          recurring_rate_applied_at?: string | null
          season_year?: number
          settled_from_wallet?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_member_fee_payments_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_member_fee_payments_family_group_id_fkey"
            columns: ["family_group_id"]
            isOneToOne: false
            referencedRelation: "club_family_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_member_fee_payments_invoice_batch_id_fkey"
            columns: ["invoice_batch_id"]
            isOneToOne: false
            referencedRelation: "club_renewal_invoice_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_member_fee_payments_linked_fee_payment_id_fkey"
            columns: ["linked_fee_payment_id"]
            isOneToOne: false
            referencedRelation: "club_member_fee_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_member_fee_payments_paid_by_member_id_fkey"
            columns: ["paid_by_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_member_ladder_history: {
        Row: {
          change_source: string
          changed_by: string | null
          club_id: string
          club_member_id: string
          created_at: string
          id: string
          new_position: number | null
          old_position: number | null
        }
        ComputedFields: never
        Insert: {
          change_source?: string
          changed_by?: string | null
          club_id: string
          club_member_id: string
          created_at?: string
          id?: string
          new_position?: number | null
          old_position?: number | null
        }
        Update: {
          change_source?: string
          changed_by?: string | null
          club_id?: string
          club_member_id?: string
          created_at?: string
          id?: string
          new_position?: number | null
          old_position?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "club_member_ladder_history_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_member_permissions: {
        Row: {
          club_member_id: string
          created_at: string
          custom_permissions: string[]
          id: string
          is_full_admin: boolean
          permission_role_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_member_id: string
          created_at?: string
          custom_permissions?: string[]
          id?: string
          is_full_admin?: boolean
          permission_role_id?: string | null
          updated_at?: string
        }
        Update: {
          club_member_id?: string
          created_at?: string
          custom_permissions?: string[]
          id?: string
          is_full_admin?: boolean
          permission_role_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_member_permissions_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: true
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_member_permissions_permission_role_id_fkey"
            columns: ["permission_role_id"]
            isOneToOne: false
            referencedRelation: "club_permission_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_member_rating_history: {
        Row: {
          club_id: string
          club_member_id: string
          created_at: string
          created_by: string | null
          id: string
          model_version: string | null
          new_rating: number
          new_rating_exact: number | null
          old_rating: number | null
          old_rating_exact: number | null
          source: string
          source_id: string | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          model_version?: string | null
          new_rating: number
          new_rating_exact?: number | null
          old_rating?: number | null
          old_rating_exact?: number | null
          source: string
          source_id?: string | null
        }
        Update: {
          club_id?: string
          club_member_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          model_version?: string | null
          new_rating?: number
          new_rating_exact?: number | null
          old_rating?: number | null
          old_rating_exact?: number | null
          source?: string
          source_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_member_rating_history_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_member_rating_history_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_member_ratings: {
        Row: {
          club_id: string
          club_member_id: string
          rated_results: number
          rating: number
          rating_exact: number | null
          seeded_from_ladder: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          rated_results?: number
          rating: number
          rating_exact?: number | null
          seeded_from_ladder?: boolean
          updated_at?: string
        }
        Update: {
          club_id?: string
          club_member_id?: string
          rated_results?: number
          rating?: number
          rating_exact?: number | null
          seeded_from_ladder?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_member_ratings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_member_ratings_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: true
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_members: {
        Row: {
          access_suspended_at: string | null
          address: string | null
          application_progress: Json | null
          applied_at: string | null
          approved_at: string | null
          approved_by: string | null
          avatar_url: string | null
          billing_exempt: boolean
          club_id: string
          club_member_number: string | null
          committee_fee_auto_at: string | null
          committee_prev_fee_category_id: string | null
          cross_gender_ladder_position: number | null
          email: string | null
          enable_league_association_id: string | null
          face_consent_at: string | null
          face_provider_person_id: string | null
          face_provisioned_at: string | null
          fee_category_id: string | null
          free_lights_override: boolean | null
          free_lights_yearly_limit: number | null
          gender: string | null
          gobook_client_id: number | null
          gobook_client_name: string | null
          gobook_linked_at: string | null
          home_club_id: string | null
          home_club_name: string | null
          id: string
          id_number: string | null
          is_league_only_membership: boolean
          is_non_playing: boolean
          is_pending_approval: boolean
          join_kind: string | null
          join_source: string | null
          joined_at: string
          joined_via_tournament_id: string | null
          ladder_admin_status: string | null
          ladder_position: number | null
          name: string | null
          occupation: string | null
          pending_captain_claim: boolean
          person_id: string | null
          phone: string | null
          plays_league: boolean
          ranking_points: number
          role: Database["public"]["Enums"]["club_member_role"]
          skill_level: string | null
          skills: string[]
          skills_other: string | null
          skills_updated_at: string | null
          sms_opt_out: boolean
          status: Database["public"]["Enums"]["member_status"]
          suspended_at: string | null
          suspended_until: string | null
          suspension_cleared_at: string | null
          suspension_manual: boolean
          suspension_outstanding: number | null
          suspension_reason: string | null
          suspension_status: Database["public"]["Enums"]["member_suspension_status"]
          updated_at: string
          user_id: string | null
          volunteer_willing: boolean
          whatsapp_opt_out: boolean
        }
        ComputedFields: never
        Insert: {
          access_suspended_at?: string | null
          address?: string | null
          application_progress?: Json | null
          applied_at?: string | null
          approved_at?: string | null
          approved_by?: string | null
          avatar_url?: string | null
          billing_exempt?: boolean
          club_id: string
          club_member_number?: string | null
          committee_fee_auto_at?: string | null
          committee_prev_fee_category_id?: string | null
          cross_gender_ladder_position?: number | null
          email?: string | null
          enable_league_association_id?: string | null
          face_consent_at?: string | null
          face_provider_person_id?: string | null
          face_provisioned_at?: string | null
          fee_category_id?: string | null
          free_lights_override?: boolean | null
          free_lights_yearly_limit?: number | null
          gender?: string | null
          gobook_client_id?: number | null
          gobook_client_name?: string | null
          gobook_linked_at?: string | null
          home_club_id?: string | null
          home_club_name?: string | null
          id?: string
          id_number?: string | null
          is_league_only_membership?: boolean
          is_non_playing?: boolean
          is_pending_approval?: boolean
          join_kind?: string | null
          join_source?: string | null
          joined_at?: string
          joined_via_tournament_id?: string | null
          ladder_admin_status?: string | null
          ladder_position?: number | null
          name?: string | null
          occupation?: string | null
          pending_captain_claim?: boolean
          person_id?: string | null
          phone?: string | null
          plays_league?: boolean
          ranking_points?: number
          role?: Database["public"]["Enums"]["club_member_role"]
          skill_level?: string | null
          skills?: string[]
          skills_other?: string | null
          skills_updated_at?: string | null
          sms_opt_out?: boolean
          status?: Database["public"]["Enums"]["member_status"]
          suspended_at?: string | null
          suspended_until?: string | null
          suspension_cleared_at?: string | null
          suspension_manual?: boolean
          suspension_outstanding?: number | null
          suspension_reason?: string | null
          suspension_status?: Database["public"]["Enums"]["member_suspension_status"]
          updated_at?: string
          user_id?: string | null
          volunteer_willing?: boolean
          whatsapp_opt_out?: boolean
        }
        Update: {
          access_suspended_at?: string | null
          address?: string | null
          application_progress?: Json | null
          applied_at?: string | null
          approved_at?: string | null
          approved_by?: string | null
          avatar_url?: string | null
          billing_exempt?: boolean
          club_id?: string
          club_member_number?: string | null
          committee_fee_auto_at?: string | null
          committee_prev_fee_category_id?: string | null
          cross_gender_ladder_position?: number | null
          email?: string | null
          enable_league_association_id?: string | null
          face_consent_at?: string | null
          face_provider_person_id?: string | null
          face_provisioned_at?: string | null
          fee_category_id?: string | null
          free_lights_override?: boolean | null
          free_lights_yearly_limit?: number | null
          gender?: string | null
          gobook_client_id?: number | null
          gobook_client_name?: string | null
          gobook_linked_at?: string | null
          home_club_id?: string | null
          home_club_name?: string | null
          id?: string
          id_number?: string | null
          is_league_only_membership?: boolean
          is_non_playing?: boolean
          is_pending_approval?: boolean
          join_kind?: string | null
          join_source?: string | null
          joined_at?: string
          joined_via_tournament_id?: string | null
          ladder_admin_status?: string | null
          ladder_position?: number | null
          name?: string | null
          occupation?: string | null
          pending_captain_claim?: boolean
          person_id?: string | null
          phone?: string | null
          plays_league?: boolean
          ranking_points?: number
          role?: Database["public"]["Enums"]["club_member_role"]
          skill_level?: string | null
          skills?: string[]
          skills_other?: string | null
          skills_updated_at?: string | null
          sms_opt_out?: boolean
          status?: Database["public"]["Enums"]["member_status"]
          suspended_at?: string | null
          suspended_until?: string | null
          suspension_cleared_at?: string | null
          suspension_manual?: boolean
          suspension_outstanding?: number | null
          suspension_reason?: string | null
          suspension_status?: Database["public"]["Enums"]["member_suspension_status"]
          updated_at?: string
          user_id?: string | null
          volunteer_willing?: boolean
          whatsapp_opt_out?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "club_members_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_members_committee_prev_fee_category_id_fkey"
            columns: ["committee_prev_fee_category_id"]
            isOneToOne: false
            referencedRelation: "member_fee_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_members_enable_league_association_id_fkey"
            columns: ["enable_league_association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "club_members_enable_league_association_id_fkey"
            columns: ["enable_league_association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_members_fee_category_id_fkey"
            columns: ["fee_category_id"]
            isOneToOne: false
            referencedRelation: "member_fee_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_members_home_club_id_fkey"
            columns: ["home_club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_members_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_members_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_members_user_id_profiles_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_membership_rule_versions: {
        Row: {
          club_id: string
          created_at: string
          created_by: string | null
          documents: NonNullable<Json>
          id: string
          rules_text: string
          version: number
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          created_by?: string | null
          documents?: NonNullable<Json>
          id?: string
          rules_text?: string
          version: number
        }
        Update: {
          club_id?: string
          created_at?: string
          created_by?: string | null
          documents?: NonNullable<Json>
          id?: string
          rules_text?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "club_membership_rule_versions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_membership_rules: {
        Row: {
          acceptance_statement: string
          club_id: string
          created_at: string
          current_version: number
          documents: NonNullable<Json>
          id: string
          require_acceptance: boolean
          rules_text: string
          show_on_landing: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          acceptance_statement?: string
          club_id: string
          created_at?: string
          current_version?: number
          documents?: NonNullable<Json>
          id?: string
          require_acceptance?: boolean
          rules_text?: string
          show_on_landing?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          acceptance_statement?: string
          club_id?: string
          created_at?: string
          current_version?: number
          documents?: NonNullable<Json>
          id?: string
          require_acceptance?: boolean
          rules_text?: string
          show_on_landing?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_membership_rules_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_offices: {
        Row: {
          appointed_by: string | null
          club_id: string
          club_member_id: string
          created_at: string
          ended_at: string | null
          id: string
          office: string
          reason: string | null
          started_at: string
        }
        ComputedFields: never
        Insert: {
          appointed_by?: string | null
          club_id: string
          club_member_id: string
          created_at?: string
          ended_at?: string | null
          id?: string
          office: string
          reason?: string | null
          started_at?: string
        }
        Update: {
          appointed_by?: string | null
          club_id?: string
          club_member_id?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          office?: string
          reason?: string | null
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_offices_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_offices_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_payment_gateway_fees: {
        Row: {
          add_vat: boolean
          club_id: string
          fee_fixed: number
          fee_pct: number
          method: string
          provider: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          add_vat?: boolean
          club_id: string
          fee_fixed?: number
          fee_pct: number
          method: string
          provider: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          add_vat?: boolean
          club_id?: string
          fee_fixed?: number
          fee_pct?: number
          method?: string
          provider?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_payment_gateway_fees_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_permission_roles: {
        Row: {
          club_id: string
          created_at: string
          id: string
          is_full_admin: boolean
          permissions: string[]
          role_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          is_full_admin?: boolean
          permissions?: string[]
          role_name: string
          updated_at?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          is_full_admin?: boolean
          permissions?: string[]
          role_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_permission_roles_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_permission_settings: {
        Row: {
          club_id: string
          created_at: string
          discount_second_approval_cents: number
          journal_second_approval_cents: number
          legacy_mode: boolean
          new_permissions_enabled: boolean
          refund_second_approval: boolean
          shadow_mode: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          discount_second_approval_cents?: number
          journal_second_approval_cents?: number
          legacy_mode?: boolean
          new_permissions_enabled?: boolean
          refund_second_approval?: boolean
          shadow_mode?: boolean
          updated_at?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          discount_second_approval_cents?: number
          journal_second_approval_cents?: number
          legacy_mode?: boolean
          new_permissions_enabled?: boolean
          refund_second_approval?: boolean
          shadow_mode?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_permission_settings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_permission_snapshots: {
        Row: {
          club_id: string
          club_member_id: string
          custom_permissions: string[] | null
          id: string
          is_full_admin: boolean | null
          member_role: string | null
          permission_role_id: string | null
          reason: string | null
          role_is_full_admin: boolean | null
          role_name: string | null
          role_permissions: string[] | null
          taken_at: string
          taken_by: string | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          custom_permissions?: string[] | null
          id?: string
          is_full_admin?: boolean | null
          member_role?: string | null
          permission_role_id?: string | null
          reason?: string | null
          role_is_full_admin?: boolean | null
          role_name?: string | null
          role_permissions?: string[] | null
          taken_at?: string
          taken_by?: string | null
        }
        Update: {
          club_id?: string
          club_member_id?: string
          custom_permissions?: string[] | null
          id?: string
          is_full_admin?: boolean | null
          member_role?: string | null
          permission_role_id?: string | null
          reason?: string | null
          role_is_full_admin?: boolean | null
          role_name?: string | null
          role_permissions?: string[] | null
          taken_at?: string
          taken_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_permission_snapshots_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_permission_snapshots_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      club_ranking_rule_versions: {
        Row: {
          club_id: string
          created_at: string
          created_by: string | null
          effective_from: string
          id: string
          note: string | null
          settings: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          id?: string
          note?: string | null
          settings: NonNullable<Json>
          version: number
        }
        Update: {
          club_id?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          id?: string
          note?: string | null
          settings?: NonNullable<Json>
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "club_ranking_rule_versions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_ranking_snapshot_entries: {
        Row: {
          club_id: string
          club_member_id: string
          created_at: string
          id: string
          ladder_position: number | null
          rank: number
          ranking_points: number
          snapshot_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          created_at?: string
          id?: string
          ladder_position?: number | null
          rank: number
          ranking_points?: number
          snapshot_id: string
        }
        Update: {
          club_id?: string
          club_member_id?: string
          created_at?: string
          id?: string
          ladder_position?: number | null
          rank?: number
          ranking_points?: number
          snapshot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_ranking_snapshot_entries_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_ranking_snapshot_entries_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_ranking_snapshot_entries_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "club_ranking_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      club_ranking_snapshots: {
        Row: {
          club_id: string
          created_at: string
          id: string
          member_count: number
          period_start: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          member_count?: number
          period_start: string
          updated_at?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          member_count?: number
          period_start?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_ranking_snapshots_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_rating_proposals: {
        Row: {
          applied_count: number | null
          club_id: string
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          id: string
          model_version: string
          payload: NonNullable<Json>
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          applied_count?: number | null
          club_id: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          model_version: string
          payload: NonNullable<Json>
          status?: string
          title: string
        }
        Update: {
          applied_count?: number | null
          club_id?: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          model_version?: string
          payload?: NonNullable<Json>
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_rating_proposals_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_recurring_settings: {
        Row: {
          allowed_months: number[]
          arrears_enabled: boolean
          arrears_from: string | null
          arrears_max_months: number
          arrears_min_amount: number
          arrears_until: string | null
          club_id: string
          created_at: string
          recurring_enabled: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          allowed_months?: number[]
          arrears_enabled?: boolean
          arrears_from?: string | null
          arrears_max_months?: number
          arrears_min_amount?: number
          arrears_until?: string | null
          club_id: string
          created_at?: string
          recurring_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allowed_months?: number[]
          arrears_enabled?: boolean
          arrears_from?: string | null
          arrears_max_months?: number
          arrears_min_amount?: number
          arrears_until?: string | null
          club_id?: string
          created_at?: string
          recurring_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_recurring_settings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_recurring_transactions: {
        Row: {
          account: string
          active: boolean
          amount: number
          club_id: string
          created_at: string
          created_by: string | null
          custom_account_id: string | null
          description: string
          direction: string
          frequency: string
          gateway_fee_rate: number
          id: string
          member_id: string | null
          method: string
          next_due: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account: string
          active?: boolean
          amount: number
          club_id: string
          created_at?: string
          created_by?: string | null
          custom_account_id?: string | null
          description: string
          direction: string
          frequency: string
          gateway_fee_rate?: number
          id?: string
          member_id?: string | null
          method: string
          next_due: string
          updated_at?: string
        }
        Update: {
          account?: string
          active?: boolean
          amount?: number
          club_id?: string
          created_at?: string
          created_by?: string | null
          custom_account_id?: string | null
          description?: string
          direction?: string
          frequency?: string
          gateway_fee_rate?: number
          id?: string
          member_id?: string | null
          method?: string
          next_due?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_recurring_transactions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_registration_openings: {
        Row: {
          club_id: string
          declared_role: string
          opened_at: string
          requester_email: string
          requester_name: string
          requester_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          declared_role: string
          opened_at?: string
          requester_email: string
          requester_name: string
          requester_user_id?: string | null
        }
        Update: {
          club_id?: string
          declared_role?: string
          opened_at?: string
          requester_email?: string
          requester_name?: string
          requester_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_registration_openings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_renewal_invoice_batches: {
        Row: {
          club_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_count: number
          id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_count?: number
          id?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_count?: number
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_renewal_invoice_batches_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_router_alert_settings: {
        Row: {
          club_id: string
          created_at: string
          id: string
          notify_email: boolean
          notify_offline: boolean
          notify_push: boolean
          recipients: string[]
          thresholds: number[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          notify_email?: boolean
          notify_offline?: boolean
          notify_push?: boolean
          recipients?: string[]
          thresholds?: number[]
          updated_at?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          notify_email?: boolean
          notify_offline?: boolean
          notify_push?: boolean
          recipients?: string[]
          thresholds?: number[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_router_alert_settings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_router_alerts: {
        Row: {
          bundle_id: string | null
          channels: string[]
          club_id: string
          id: string
          kind: string
          message: string | null
          sent_at: string
          threshold: number | null
        }
        ComputedFields: never
        Insert: {
          bundle_id?: string | null
          channels?: string[]
          club_id: string
          id?: string
          kind?: string
          message?: string | null
          sent_at?: string
          threshold?: number | null
        }
        Update: {
          bundle_id?: string | null
          channels?: string[]
          club_id?: string
          id?: string
          kind?: string
          message?: string | null
          sent_at?: string
          threshold?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "club_router_alerts_bundle_id_fkey"
            columns: ["bundle_id"]
            isOneToOne: false
            referencedRelation: "club_data_bundles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_router_alerts_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_router_configs: {
        Row: {
          club_id: string
          created_at: string
          driver: string
          enabled: boolean
          host: string | null
          id: string
          last_polled_at: string | null
          last_status: NonNullable<Json>
          model: string | null
          notes: string | null
          poll_interval_minutes: number
          port: number | null
          updated_at: string
          use_https: boolean
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          driver?: string
          enabled?: boolean
          host?: string | null
          id?: string
          last_polled_at?: string | null
          last_status?: NonNullable<Json>
          model?: string | null
          notes?: string | null
          poll_interval_minutes?: number
          port?: number | null
          updated_at?: string
          use_https?: boolean
        }
        Update: {
          club_id?: string
          created_at?: string
          driver?: string
          enabled?: boolean
          host?: string | null
          id?: string
          last_polled_at?: string | null
          last_status?: NonNullable<Json>
          model?: string | null
          notes?: string | null
          poll_interval_minutes?: number
          port?: number | null
          updated_at?: string
          use_https?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "club_router_configs_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_router_polls: {
        Row: {
          bundle_id: string | null
          club_id: string
          created_at: string
          error: string | null
          id: string
          online: boolean
          polled_at: string
          raw: NonNullable<Json>
          signal_strength: number | null
          signal_unit: string | null
          total_bytes: number | null
          uptime_seconds: number | null
        }
        ComputedFields: never
        Insert: {
          bundle_id?: string | null
          club_id: string
          created_at?: string
          error?: string | null
          id?: string
          online?: boolean
          polled_at?: string
          raw?: NonNullable<Json>
          signal_strength?: number | null
          signal_unit?: string | null
          total_bytes?: number | null
          uptime_seconds?: number | null
        }
        Update: {
          bundle_id?: string | null
          club_id?: string
          created_at?: string
          error?: string | null
          id?: string
          online?: boolean
          polled_at?: string
          raw?: NonNullable<Json>
          signal_strength?: number | null
          signal_unit?: string | null
          total_bytes?: number | null
          uptime_seconds?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "club_router_polls_bundle_id_fkey"
            columns: ["bundle_id"]
            isOneToOne: false
            referencedRelation: "club_data_bundles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_router_polls_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_rule_acceptances: {
        Row: {
          accepted_at: string
          club_id: string
          club_member_id: string | null
          created_at: string
          id: string
          statement: string
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          club_id: string
          club_member_id?: string | null
          created_at?: string
          id?: string
          statement?: string
          user_id?: string
          version?: number
        }
        Update: {
          accepted_at?: string
          club_id?: string
          club_member_id?: string | null
          created_at?: string
          id?: string
          statement?: string
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "club_rule_acceptances_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_secrets: {
        Row: {
          access_control_api_key: string | null
          access_control_api_url: string | null
          access_control_type: string | null
          access_provider: string | null
          bank_account_name: string | null
          bank_account_number: string | null
          bank_branch_code: string | null
          bank_name: string | null
          bank_reference: string | null
          ble_fallback_enabled: boolean
          club_id: string
          created_at: string
          fluss_api_token: string | null
          fluss_default_device_id: string | null
          gobook_api_password: string | null
          gobook_api_username: string | null
          id: string
          payment_gateway_credentials: Json | null
          payment_gateway_secret_key: string | null
          relay_device_type: string
          router_api_token: string | null
          router_password: string | null
          router_username: string | null
          sender_email: string | null
          sender_name: string | null
          shelly_auth_key: string | null
          shelly_ble_control_password: string | null
          shelly_door_ble_mac: string | null
          shelly_door_channel: number | null
          shelly_door_device_id: string | null
          shelly_door_inverted: boolean
          shelly_door_pulse_ms: number | null
          shelly_server_url: string | null
          smtp_host: string | null
          smtp_pass: string | null
          smtp_port: number | null
          smtp_user: string | null
          updated_at: string
          whatsapp_account_sid: string | null
          whatsapp_auth_token: string | null
          whatsapp_from: string | null
          wifi_charge_enabled: boolean
          wifi_enabled: boolean
          wifi_fee_id: string | null
          wifi_hidden: boolean
          wifi_monthly_fee: number
          wifi_notes: string | null
          wifi_password: string | null
          wifi_security: string
          wifi_ssid: string | null
          wifi_visitors_allowed: boolean
          zk_area_id: string | null
          zk_base_url: string | null
          zk_door_group: string | null
          zk_password: string | null
          zk_username: string | null
          zk_webhook_secret: string | null
        }
        ComputedFields: never
        Insert: {
          access_control_api_key?: string | null
          access_control_api_url?: string | null
          access_control_type?: string | null
          access_provider?: string | null
          bank_account_name?: string | null
          bank_account_number?: string | null
          bank_branch_code?: string | null
          bank_name?: string | null
          bank_reference?: string | null
          ble_fallback_enabled?: boolean
          club_id: string
          created_at?: string
          fluss_api_token?: string | null
          fluss_default_device_id?: string | null
          gobook_api_password?: string | null
          gobook_api_username?: string | null
          id?: string
          payment_gateway_credentials?: Json | null
          payment_gateway_secret_key?: string | null
          relay_device_type?: string
          router_api_token?: string | null
          router_password?: string | null
          router_username?: string | null
          sender_email?: string | null
          sender_name?: string | null
          shelly_auth_key?: string | null
          shelly_ble_control_password?: string | null
          shelly_door_ble_mac?: string | null
          shelly_door_channel?: number | null
          shelly_door_device_id?: string | null
          shelly_door_inverted?: boolean
          shelly_door_pulse_ms?: number | null
          shelly_server_url?: string | null
          smtp_host?: string | null
          smtp_pass?: string | null
          smtp_port?: number | null
          smtp_user?: string | null
          updated_at?: string
          whatsapp_account_sid?: string | null
          whatsapp_auth_token?: string | null
          whatsapp_from?: string | null
          wifi_charge_enabled?: boolean
          wifi_enabled?: boolean
          wifi_fee_id?: string | null
          wifi_hidden?: boolean
          wifi_monthly_fee?: number
          wifi_notes?: string | null
          wifi_password?: string | null
          wifi_security?: string
          wifi_ssid?: string | null
          wifi_visitors_allowed?: boolean
          zk_area_id?: string | null
          zk_base_url?: string | null
          zk_door_group?: string | null
          zk_password?: string | null
          zk_username?: string | null
          zk_webhook_secret?: string | null
        }
        Update: {
          access_control_api_key?: string | null
          access_control_api_url?: string | null
          access_control_type?: string | null
          access_provider?: string | null
          bank_account_name?: string | null
          bank_account_number?: string | null
          bank_branch_code?: string | null
          bank_name?: string | null
          bank_reference?: string | null
          ble_fallback_enabled?: boolean
          club_id?: string
          created_at?: string
          fluss_api_token?: string | null
          fluss_default_device_id?: string | null
          gobook_api_password?: string | null
          gobook_api_username?: string | null
          id?: string
          payment_gateway_credentials?: Json | null
          payment_gateway_secret_key?: string | null
          relay_device_type?: string
          router_api_token?: string | null
          router_password?: string | null
          router_username?: string | null
          sender_email?: string | null
          sender_name?: string | null
          shelly_auth_key?: string | null
          shelly_ble_control_password?: string | null
          shelly_door_ble_mac?: string | null
          shelly_door_channel?: number | null
          shelly_door_device_id?: string | null
          shelly_door_inverted?: boolean
          shelly_door_pulse_ms?: number | null
          shelly_server_url?: string | null
          smtp_host?: string | null
          smtp_pass?: string | null
          smtp_port?: number | null
          smtp_user?: string | null
          updated_at?: string
          whatsapp_account_sid?: string | null
          whatsapp_auth_token?: string | null
          whatsapp_from?: string | null
          wifi_charge_enabled?: boolean
          wifi_enabled?: boolean
          wifi_fee_id?: string | null
          wifi_hidden?: boolean
          wifi_monthly_fee?: number
          wifi_notes?: string | null
          wifi_password?: string | null
          wifi_security?: string
          wifi_ssid?: string | null
          wifi_visitors_allowed?: boolean
          zk_area_id?: string | null
          zk_base_url?: string | null
          zk_door_group?: string | null
          zk_password?: string | null
          zk_username?: string | null
          zk_webhook_secret?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_secrets_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_subscription_baselines: {
        Row: {
          amount: number
          billing_cycle: string
          club_id: string
          created_at: string
          currency: string
          effective_from: string
          federation_id: string | null
          id: string
          member_count: number
          note: string | null
          region: string | null
          set_by: string | null
          set_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          billing_cycle?: string
          club_id: string
          created_at?: string
          currency?: string
          effective_from?: string
          federation_id?: string | null
          id?: string
          member_count: number
          note?: string | null
          region?: string | null
          set_by?: string | null
          set_by_name?: string | null
        }
        Update: {
          amount?: number
          billing_cycle?: string
          club_id?: string
          created_at?: string
          currency?: string
          effective_from?: string
          federation_id?: string | null
          id?: string
          member_count?: number
          note?: string | null
          region?: string | null
          set_by?: string | null
          set_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_subscription_baselines_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_subscriptions: {
        Row: {
          amount_due: number
          cancelled_at: string | null
          club_id: string
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          last_payment_at: string | null
          member_count: number
          plan_id: string | null
          status: string
          trial_ends_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_due?: number
          cancelled_at?: string | null
          club_id: string
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          last_payment_at?: string | null
          member_count?: number
          plan_id?: string | null
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          amount_due?: number
          cancelled_at?: string | null
          club_id?: string
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          last_payment_at?: string | null
          member_count?: number
          plan_id?: string | null
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_subscriptions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      club_visitor_home_clubs: {
        Row: {
          club_id: string | null
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          club_id?: string | null
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_visitor_home_clubs_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_visitor_passes: {
        Row: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          club_id: string
          club_member_id: string
          created_at: string
          fee_category_id: string | null
          fee_payment_id: string | null
          id: string
          pass_kind: string
          status: string
          updated_at: string
          valid_from: string | null
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          club_id: string
          club_member_id: string
          created_at?: string
          fee_category_id?: string | null
          fee_payment_id?: string | null
          id?: string
          pass_kind: string
          status?: string
          updated_at?: string
          valid_from?: string | null
          valid_until?: string | null
        }
        Update: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          club_id?: string
          club_member_id?: string
          created_at?: string
          fee_category_id?: string | null
          fee_payment_id?: string | null
          id?: string
          pass_kind?: string
          status?: string
          updated_at?: string
          valid_from?: string | null
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_visitor_passes_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_visitor_passes_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_visitor_passes_fee_category_id_fkey"
            columns: ["fee_category_id"]
            isOneToOne: false
            referencedRelation: "member_fee_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_visitor_passes_fee_payment_id_fkey"
            columns: ["fee_payment_id"]
            isOneToOne: false
            referencedRelation: "club_member_fee_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      club_visitors: {
        Row: {
          category: string
          club_id: string
          created_at: string
          email: string | null
          first_name: string
          home_club_name: string
          id: string
          last_name: string
          member_number: string | null
          phone: string | null
          visitor_fee_charged_at: string | null
          visitor_fee_due: number
        }
        ComputedFields: never
        Insert: {
          category?: string
          club_id: string
          created_at?: string
          email?: string | null
          first_name: string
          home_club_name?: string
          id?: string
          last_name: string
          member_number?: string | null
          phone?: string | null
          visitor_fee_charged_at?: string | null
          visitor_fee_due?: number
        }
        Update: {
          category?: string
          club_id?: string
          created_at?: string
          email?: string | null
          first_name?: string
          home_club_name?: string
          id?: string
          last_name?: string
          member_number?: string | null
          phone?: string | null
          visitor_fee_charged_at?: string | null
          visitor_fee_due?: number
        }
        Relationships: [
          {
            foreignKeyName: "club_visitors_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_whatsapp_invoices: {
        Row: {
          club_id: string
          created_at: string
          currency: string
          id: string
          issued_at: string
          marketing_count: number
          message_count: number
          paid_at: string | null
          period_end: string
          period_start: string
          service_count: number
          status: string
          subtotal: number
          total: number
          updated_at: string
          utility_count: number
          vat_amount: number
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          currency?: string
          id?: string
          issued_at?: string
          marketing_count?: number
          message_count?: number
          paid_at?: string | null
          period_end: string
          period_start: string
          service_count?: number
          status?: string
          subtotal?: number
          total?: number
          updated_at?: string
          utility_count?: number
          vat_amount?: number
        }
        Update: {
          club_id?: string
          created_at?: string
          currency?: string
          id?: string
          issued_at?: string
          marketing_count?: number
          message_count?: number
          paid_at?: string | null
          period_end?: string
          period_start?: string
          service_count?: number
          status?: string
          subtotal?: number
          total?: number
          updated_at?: string
          utility_count?: number
          vat_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "club_whatsapp_invoices_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_wifi_subscriptions: {
        Row: {
          active: boolean
          auto_renew: boolean
          cancelled_at: string | null
          club_id: string
          club_member_id: string
          created_at: string
          current_period_end: string
          id: string
          last_billed_period: string | null
          monthly_fee: number
          started_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          auto_renew?: boolean
          cancelled_at?: string | null
          club_id: string
          club_member_id: string
          created_at?: string
          current_period_end?: string
          id?: string
          last_billed_period?: string | null
          monthly_fee?: number
          started_at?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          auto_renew?: boolean
          cancelled_at?: string | null
          club_id?: string
          club_member_id?: string
          created_at?: string
          current_period_end?: string
          id?: string
          last_billed_period?: string | null
          monthly_fee?: number
          started_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_wifi_subscriptions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_wifi_subscriptions_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: true
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      clubs: {
        Row: {
          accepted_payment_methods: string[]
          address: string | null
          allow_annual_billing: boolean
          allow_biannual_billing: boolean
          allow_simultaneous_court_bookings: boolean
          allow_solo_bookings: boolean
          annual_billing_request_note: string | null
          annual_billing_requested_at: string | null
          annual_billing_requested_by: string | null
          arrival_grace_minutes: number
          arrival_lights_off: boolean
          arrival_penalty_scope: string
          arrival_release_slot: boolean
          attendance_observation_started_at: string | null
          attendance_observation_until: string | null
          auto_number_existing_onboarding: boolean
          bar_account_tab_enabled: boolean
          bar_card_provider: string | null
          bar_card_swipe_enabled: boolean
          bar_cash_enabled: boolean
          bar_order_process_enabled: boolean
          bar_orders_open_until: string | null
          bar_orders_opened_by: string | null
          bar_pay_online_enabled: boolean
          baseline_amount: number | null
          baseline_currency: string | null
          baseline_cycle: string | null
          baseline_member_count: number | null
          baseline_set_at: string | null
          block_back_to_back_bookings: boolean
          booking_confirm_channels: string[]
          booking_confirm_enabled: boolean
          booking_days_ahead: number
          booking_last_slot_time: string
          booking_open_time: string
          booking_reminder_channels: string[]
          booking_reminder_enabled: boolean
          booking_reminder_hours: number
          booking_slot_minutes: number
          chairman_member_id: string | null
          challenge_levels_up: number | null
          champ_result_emails: boolean
          club_captain_member_id: string | null
          club_manager_member_id: string | null
          contact_person_name: string | null
          created_at: string
          created_by: string | null
          cross_gender_league_play_allowed: boolean | null
          currency_code: string
          currency_symbol: string
          door_auto_unlock_enabled: boolean
          door_auto_unlock_radius_m: number
          door_auto_unlock_seconds: number
          door_button_near_only: boolean
          door_dashboard_role_ids: string[]
          door_geofence_enabled: boolean
          door_geofence_radius_m: number
          door_latitude: number | null
          door_longitude: number | null
          door_show_on_dashboard: boolean
          dynamic_court_reflow_enabled: boolean
          early_payment_bonus_enabled: boolean
          early_payment_bonus_pay_by: string | null
          early_payment_bonus_percent: number
          early_payment_bonus_season_year: number | null
          email: string | null
          email_disclaimer: string | null
          email_signature_html: string | null
          external_booking_label: string | null
          external_booking_provider: string | null
          external_booking_url: string | null
          face_enrolment_required: boolean
          family_billing_mode: string
          fee_reminder_days_before: number | null
          fill_top_down_enabled: boolean
          fill_up_leagues_enabled: boolean
          financial_year_end_month: number
          free_lights_office_bearers: boolean
          free_lights_shared_mode: string
          free_tier_until: string | null
          free_visitor_bookings_per_year: number
          gateway_fee_pct_capitec: number | null
          gateway_fee_pct_card_intl: number | null
          gateway_fee_pct_card_local: number | null
          gateway_fee_pct_wallet: number | null
          general_management_member_id: string | null
          geo_latitude: number | null
          geo_longitude: number | null
          geo_radius_m: number
          gobook_api_enabled: boolean
          gobook_provider_id: number | null
          gobook_service_id: number | null
          gobook_url: string | null
          history_import_enabled: boolean
          history_imported_at: string | null
          honesty_bar_enabled: boolean
          host_cleaning_fee_cents_per_day: number
          host_court_fee_cents_per_hour: number
          id: string
          league_captain_member_id: string | null
          league_fee_due_day: number
          league_fee_due_month: number
          league_member_annual_fee: number
          league_week_start_dow: number
          light_fee_per_hour: number | null
          lights_auto_for_imports: boolean
          lights_auto_with_booking: boolean
          lights_integration_enabled: boolean
          logo_url: string | null
          max_bookings_per_day: number
          max_member_event_occurrences: number
          max_member_events_per_month: number
          max_peak_bookings_per_day: number
          member_activation_mode: string
          member_fee_annual: number | null
          member_fee_due_month: number | null
          member_number_length: number | null
          member_number_plain: boolean
          member_number_prefix: string | null
          member_number_start: number | null
          min_booking_balance: number | null
          mixed_ladder_enabled: boolean
          name: string
          next_invoice_seq: number
          nsa_club_id: string | null
          participation_active: boolean
          payment_gateway: string | null
          payment_gateway_fee_percent: number | null
          payment_gateway_public_key: string | null
          payment_gateways: string[]
          peak_blocked_pair_under_age: number | null
          peak_cancel_restrict_enabled: boolean
          peak_day_overrides: NonNullable<Json>
          peak_late_cancel_allowed: boolean
          peak_late_cancel_fee: number
          peak_limit_off_same_day: boolean
          peak_no_show_fee: number
          peak_penalties_enabled: boolean
          peak_penalties_enabled_at: string | null
          peak_weekday_end: string
          peak_weekday_start: string
          peak_weekend_end: string
          peak_weekend_start: string
          phone: string | null
          points_base_win: number
          points_favourite_win_min: number
          points_from_challenges: boolean
          points_from_leagues: boolean
          points_from_tournaments: boolean
          points_loser_deduction: number
          points_upset_bonus_per_rank: number
          public_applications_enabled: boolean
          ranking_points_enabled: boolean
          ranking_provisional_enabled: boolean
          ranking_provisional_min_matches: number
          ranking_provisional_start_points: number
          require_visitor_for_member_booking: boolean
          result_verify_email: boolean
          roster_seeded_at: string | null
          secretary_member_id: string | null
          shelly_integration_enabled: boolean
          shelly_supply_mode: string | null
          show_delegates_on_landing: boolean
          sla_accepted_at: string | null
          sla_accepted_by: string | null
          sla_accepted_name: string | null
          sla_accepted_role: string | null
          sla_billing_option: string | null
          sla_payment_method: string | null
          sla_version: string | null
          sms_enabled: boolean
          sms_sender_id: string | null
          subdomain: string | null
          suspension_rules: NonNullable<Json>
          tenant_type: string
          treasurer_member_id: string | null
          updated_at: string
          uses_gobook: boolean
          variance_threshold_pct: number | null
          vice_chairman_member_id: string | null
          visitor_booking_fee: number
          visitor_fee_prepay_required: boolean
          visitor_home_clubs_enabled: boolean
          visitor_pass_requires_approval: boolean
          visitor_self_booking_fee: number
          visitors_access_control: boolean
          visitors_can_book: boolean
          whatsapp_enabled: boolean
          whatsapp_opted_in_at: string | null
          whatsapp_opted_in_by: string | null
          whatsapp_rate_override: number | null
          whatsapp_sender_mode: string
        }
        ComputedFields: never
        Insert: {
          accepted_payment_methods?: string[]
          address?: string | null
          allow_annual_billing?: boolean
          allow_biannual_billing?: boolean
          allow_simultaneous_court_bookings?: boolean
          allow_solo_bookings?: boolean
          annual_billing_request_note?: string | null
          annual_billing_requested_at?: string | null
          annual_billing_requested_by?: string | null
          arrival_grace_minutes?: number
          arrival_lights_off?: boolean
          arrival_penalty_scope?: string
          arrival_release_slot?: boolean
          attendance_observation_started_at?: string | null
          attendance_observation_until?: string | null
          auto_number_existing_onboarding?: boolean
          bar_account_tab_enabled?: boolean
          bar_card_provider?: string | null
          bar_card_swipe_enabled?: boolean
          bar_cash_enabled?: boolean
          bar_order_process_enabled?: boolean
          bar_orders_open_until?: string | null
          bar_orders_opened_by?: string | null
          bar_pay_online_enabled?: boolean
          baseline_amount?: number | null
          baseline_currency?: string | null
          baseline_cycle?: string | null
          baseline_member_count?: number | null
          baseline_set_at?: string | null
          block_back_to_back_bookings?: boolean
          booking_confirm_channels?: string[]
          booking_confirm_enabled?: boolean
          booking_days_ahead?: number
          booking_last_slot_time?: string
          booking_open_time?: string
          booking_reminder_channels?: string[]
          booking_reminder_enabled?: boolean
          booking_reminder_hours?: number
          booking_slot_minutes?: number
          chairman_member_id?: string | null
          challenge_levels_up?: number | null
          champ_result_emails?: boolean
          club_captain_member_id?: string | null
          club_manager_member_id?: string | null
          contact_person_name?: string | null
          created_at?: string
          created_by?: string | null
          cross_gender_league_play_allowed?: boolean | null
          currency_code?: string
          currency_symbol?: string
          door_auto_unlock_enabled?: boolean
          door_auto_unlock_radius_m?: number
          door_auto_unlock_seconds?: number
          door_button_near_only?: boolean
          door_dashboard_role_ids?: string[]
          door_geofence_enabled?: boolean
          door_geofence_radius_m?: number
          door_latitude?: number | null
          door_longitude?: number | null
          door_show_on_dashboard?: boolean
          dynamic_court_reflow_enabled?: boolean
          early_payment_bonus_enabled?: boolean
          early_payment_bonus_pay_by?: string | null
          early_payment_bonus_percent?: number
          early_payment_bonus_season_year?: number | null
          email?: string | null
          email_disclaimer?: string | null
          email_signature_html?: string | null
          external_booking_label?: string | null
          external_booking_provider?: string | null
          external_booking_url?: string | null
          face_enrolment_required?: boolean
          family_billing_mode?: string
          fee_reminder_days_before?: number | null
          fill_top_down_enabled?: boolean
          fill_up_leagues_enabled?: boolean
          financial_year_end_month?: number
          free_lights_office_bearers?: boolean
          free_lights_shared_mode?: string
          free_tier_until?: string | null
          free_visitor_bookings_per_year?: number
          gateway_fee_pct_capitec?: number | null
          gateway_fee_pct_card_intl?: number | null
          gateway_fee_pct_card_local?: number | null
          gateway_fee_pct_wallet?: number | null
          general_management_member_id?: string | null
          geo_latitude?: number | null
          geo_longitude?: number | null
          geo_radius_m?: number
          gobook_api_enabled?: boolean
          gobook_provider_id?: number | null
          gobook_service_id?: number | null
          gobook_url?: string | null
          history_import_enabled?: boolean
          history_imported_at?: string | null
          honesty_bar_enabled?: boolean
          host_cleaning_fee_cents_per_day?: number
          host_court_fee_cents_per_hour?: number
          id?: string
          league_captain_member_id?: string | null
          league_fee_due_day?: number
          league_fee_due_month?: number
          league_member_annual_fee?: number
          league_week_start_dow?: number
          light_fee_per_hour?: number | null
          lights_auto_for_imports?: boolean
          lights_auto_with_booking?: boolean
          lights_integration_enabled?: boolean
          logo_url?: string | null
          max_bookings_per_day?: number
          max_member_event_occurrences?: number
          max_member_events_per_month?: number
          max_peak_bookings_per_day?: number
          member_activation_mode?: string
          member_fee_annual?: number | null
          member_fee_due_month?: number | null
          member_number_length?: number | null
          member_number_plain?: boolean
          member_number_prefix?: string | null
          member_number_start?: number | null
          min_booking_balance?: number | null
          mixed_ladder_enabled?: boolean
          name: string
          next_invoice_seq?: number
          nsa_club_id?: string | null
          participation_active?: boolean
          payment_gateway?: string | null
          payment_gateway_fee_percent?: number | null
          payment_gateway_public_key?: string | null
          payment_gateways?: string[]
          peak_blocked_pair_under_age?: number | null
          peak_cancel_restrict_enabled?: boolean
          peak_day_overrides?: NonNullable<Json>
          peak_late_cancel_allowed?: boolean
          peak_late_cancel_fee?: number
          peak_limit_off_same_day?: boolean
          peak_no_show_fee?: number
          peak_penalties_enabled?: boolean
          peak_penalties_enabled_at?: string | null
          peak_weekday_end?: string
          peak_weekday_start?: string
          peak_weekend_end?: string
          peak_weekend_start?: string
          phone?: string | null
          points_base_win?: number
          points_favourite_win_min?: number
          points_from_challenges?: boolean
          points_from_leagues?: boolean
          points_from_tournaments?: boolean
          points_loser_deduction?: number
          points_upset_bonus_per_rank?: number
          public_applications_enabled?: boolean
          ranking_points_enabled?: boolean
          ranking_provisional_enabled?: boolean
          ranking_provisional_min_matches?: number
          ranking_provisional_start_points?: number
          require_visitor_for_member_booking?: boolean
          result_verify_email?: boolean
          roster_seeded_at?: string | null
          secretary_member_id?: string | null
          shelly_integration_enabled?: boolean
          shelly_supply_mode?: string | null
          show_delegates_on_landing?: boolean
          sla_accepted_at?: string | null
          sla_accepted_by?: string | null
          sla_accepted_name?: string | null
          sla_accepted_role?: string | null
          sla_billing_option?: string | null
          sla_payment_method?: string | null
          sla_version?: string | null
          sms_enabled?: boolean
          sms_sender_id?: string | null
          subdomain?: string | null
          suspension_rules?: NonNullable<Json>
          tenant_type?: string
          treasurer_member_id?: string | null
          updated_at?: string
          uses_gobook?: boolean
          variance_threshold_pct?: number | null
          vice_chairman_member_id?: string | null
          visitor_booking_fee?: number
          visitor_fee_prepay_required?: boolean
          visitor_home_clubs_enabled?: boolean
          visitor_pass_requires_approval?: boolean
          visitor_self_booking_fee?: number
          visitors_access_control?: boolean
          visitors_can_book?: boolean
          whatsapp_enabled?: boolean
          whatsapp_opted_in_at?: string | null
          whatsapp_opted_in_by?: string | null
          whatsapp_rate_override?: number | null
          whatsapp_sender_mode?: string
        }
        Update: {
          accepted_payment_methods?: string[]
          address?: string | null
          allow_annual_billing?: boolean
          allow_biannual_billing?: boolean
          allow_simultaneous_court_bookings?: boolean
          allow_solo_bookings?: boolean
          annual_billing_request_note?: string | null
          annual_billing_requested_at?: string | null
          annual_billing_requested_by?: string | null
          arrival_grace_minutes?: number
          arrival_lights_off?: boolean
          arrival_penalty_scope?: string
          arrival_release_slot?: boolean
          attendance_observation_started_at?: string | null
          attendance_observation_until?: string | null
          auto_number_existing_onboarding?: boolean
          bar_account_tab_enabled?: boolean
          bar_card_provider?: string | null
          bar_card_swipe_enabled?: boolean
          bar_cash_enabled?: boolean
          bar_order_process_enabled?: boolean
          bar_orders_open_until?: string | null
          bar_orders_opened_by?: string | null
          bar_pay_online_enabled?: boolean
          baseline_amount?: number | null
          baseline_currency?: string | null
          baseline_cycle?: string | null
          baseline_member_count?: number | null
          baseline_set_at?: string | null
          block_back_to_back_bookings?: boolean
          booking_confirm_channels?: string[]
          booking_confirm_enabled?: boolean
          booking_days_ahead?: number
          booking_last_slot_time?: string
          booking_open_time?: string
          booking_reminder_channels?: string[]
          booking_reminder_enabled?: boolean
          booking_reminder_hours?: number
          booking_slot_minutes?: number
          chairman_member_id?: string | null
          challenge_levels_up?: number | null
          champ_result_emails?: boolean
          club_captain_member_id?: string | null
          club_manager_member_id?: string | null
          contact_person_name?: string | null
          created_at?: string
          created_by?: string | null
          cross_gender_league_play_allowed?: boolean | null
          currency_code?: string
          currency_symbol?: string
          door_auto_unlock_enabled?: boolean
          door_auto_unlock_radius_m?: number
          door_auto_unlock_seconds?: number
          door_button_near_only?: boolean
          door_dashboard_role_ids?: string[]
          door_geofence_enabled?: boolean
          door_geofence_radius_m?: number
          door_latitude?: number | null
          door_longitude?: number | null
          door_show_on_dashboard?: boolean
          dynamic_court_reflow_enabled?: boolean
          early_payment_bonus_enabled?: boolean
          early_payment_bonus_pay_by?: string | null
          early_payment_bonus_percent?: number
          early_payment_bonus_season_year?: number | null
          email?: string | null
          email_disclaimer?: string | null
          email_signature_html?: string | null
          external_booking_label?: string | null
          external_booking_provider?: string | null
          external_booking_url?: string | null
          face_enrolment_required?: boolean
          family_billing_mode?: string
          fee_reminder_days_before?: number | null
          fill_top_down_enabled?: boolean
          fill_up_leagues_enabled?: boolean
          financial_year_end_month?: number
          free_lights_office_bearers?: boolean
          free_lights_shared_mode?: string
          free_tier_until?: string | null
          free_visitor_bookings_per_year?: number
          gateway_fee_pct_capitec?: number | null
          gateway_fee_pct_card_intl?: number | null
          gateway_fee_pct_card_local?: number | null
          gateway_fee_pct_wallet?: number | null
          general_management_member_id?: string | null
          geo_latitude?: number | null
          geo_longitude?: number | null
          geo_radius_m?: number
          gobook_api_enabled?: boolean
          gobook_provider_id?: number | null
          gobook_service_id?: number | null
          gobook_url?: string | null
          history_import_enabled?: boolean
          history_imported_at?: string | null
          honesty_bar_enabled?: boolean
          host_cleaning_fee_cents_per_day?: number
          host_court_fee_cents_per_hour?: number
          id?: string
          league_captain_member_id?: string | null
          league_fee_due_day?: number
          league_fee_due_month?: number
          league_member_annual_fee?: number
          league_week_start_dow?: number
          light_fee_per_hour?: number | null
          lights_auto_for_imports?: boolean
          lights_auto_with_booking?: boolean
          lights_integration_enabled?: boolean
          logo_url?: string | null
          max_bookings_per_day?: number
          max_member_event_occurrences?: number
          max_member_events_per_month?: number
          max_peak_bookings_per_day?: number
          member_activation_mode?: string
          member_fee_annual?: number | null
          member_fee_due_month?: number | null
          member_number_length?: number | null
          member_number_plain?: boolean
          member_number_prefix?: string | null
          member_number_start?: number | null
          min_booking_balance?: number | null
          mixed_ladder_enabled?: boolean
          name?: string
          next_invoice_seq?: number
          nsa_club_id?: string | null
          participation_active?: boolean
          payment_gateway?: string | null
          payment_gateway_fee_percent?: number | null
          payment_gateway_public_key?: string | null
          payment_gateways?: string[]
          peak_blocked_pair_under_age?: number | null
          peak_cancel_restrict_enabled?: boolean
          peak_day_overrides?: NonNullable<Json>
          peak_late_cancel_allowed?: boolean
          peak_late_cancel_fee?: number
          peak_limit_off_same_day?: boolean
          peak_no_show_fee?: number
          peak_penalties_enabled?: boolean
          peak_penalties_enabled_at?: string | null
          peak_weekday_end?: string
          peak_weekday_start?: string
          peak_weekend_end?: string
          peak_weekend_start?: string
          phone?: string | null
          points_base_win?: number
          points_favourite_win_min?: number
          points_from_challenges?: boolean
          points_from_leagues?: boolean
          points_from_tournaments?: boolean
          points_loser_deduction?: number
          points_upset_bonus_per_rank?: number
          public_applications_enabled?: boolean
          ranking_points_enabled?: boolean
          ranking_provisional_enabled?: boolean
          ranking_provisional_min_matches?: number
          ranking_provisional_start_points?: number
          require_visitor_for_member_booking?: boolean
          result_verify_email?: boolean
          roster_seeded_at?: string | null
          secretary_member_id?: string | null
          shelly_integration_enabled?: boolean
          shelly_supply_mode?: string | null
          show_delegates_on_landing?: boolean
          sla_accepted_at?: string | null
          sla_accepted_by?: string | null
          sla_accepted_name?: string | null
          sla_accepted_role?: string | null
          sla_billing_option?: string | null
          sla_payment_method?: string | null
          sla_version?: string | null
          sms_enabled?: boolean
          sms_sender_id?: string | null
          subdomain?: string | null
          suspension_rules?: NonNullable<Json>
          tenant_type?: string
          treasurer_member_id?: string | null
          updated_at?: string
          uses_gobook?: boolean
          variance_threshold_pct?: number | null
          vice_chairman_member_id?: string | null
          visitor_booking_fee?: number
          visitor_fee_prepay_required?: boolean
          visitor_home_clubs_enabled?: boolean
          visitor_pass_requires_approval?: boolean
          visitor_self_booking_fee?: number
          visitors_access_control?: boolean
          visitors_can_book?: boolean
          whatsapp_enabled?: boolean
          whatsapp_opted_in_at?: string | null
          whatsapp_opted_in_by?: string | null
          whatsapp_rate_override?: number | null
          whatsapp_sender_mode?: string
        }
        Relationships: [
          {
            foreignKeyName: "clubs_chairman_member_id_fkey"
            columns: ["chairman_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clubs_club_captain_member_id_fkey"
            columns: ["club_captain_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clubs_club_manager_member_id_fkey"
            columns: ["club_manager_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clubs_general_management_member_id_fkey"
            columns: ["general_management_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clubs_league_captain_member_id_fkey"
            columns: ["league_captain_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clubs_secretary_member_id_fkey"
            columns: ["secretary_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clubs_treasurer_member_id_fkey"
            columns: ["treasurer_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clubs_vice_chairman_member_id_fkey"
            columns: ["vice_chairman_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_campaigns: {
        Row: {
          action: NonNullable<Json>
          audience_filter: NonNullable<Json>
          audience_league_id: string | null
          audience_member_ids: string[]
          audience_type: string
          channels: string[]
          club_id: string
          content: NonNullable<Json>
          created_at: string
          created_by: string | null
          failed_count: number
          id: string
          last_error: string | null
          name: string
          scheduled_for: string | null
          secondary_action: Json | null
          sent_at: string | null
          sent_count: number
          skipped_count: number
          started_at: string | null
          status: string
          template_id: string | null
          total_recipients: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action?: NonNullable<Json>
          audience_filter?: NonNullable<Json>
          audience_league_id?: string | null
          audience_member_ids?: string[]
          audience_type?: string
          channels?: string[]
          club_id: string
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          last_error?: string | null
          name?: string
          scheduled_for?: string | null
          secondary_action?: Json | null
          sent_at?: string | null
          sent_count?: number
          skipped_count?: number
          started_at?: string | null
          status?: string
          template_id?: string | null
          total_recipients?: number
          updated_at?: string
        }
        Update: {
          action?: NonNullable<Json>
          audience_filter?: NonNullable<Json>
          audience_league_id?: string | null
          audience_member_ids?: string[]
          audience_type?: string
          channels?: string[]
          club_id?: string
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          last_error?: string | null
          name?: string
          scheduled_for?: string | null
          secondary_action?: Json | null
          sent_at?: string | null
          sent_count?: number
          skipped_count?: number
          started_at?: string | null
          status?: string
          template_id?: string | null
          total_recipients?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comms_campaigns_audience_league_id_fkey"
            columns: ["audience_league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_campaigns_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_campaigns_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "comms_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_deliveries: {
        Row: {
          campaign_id: string
          channel: string
          club_id: string
          club_member_id: string | null
          created_at: string
          error_message: string | null
          id: string
          recipient_name: string | null
          sent_at: string | null
          status: string
          target: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          channel: string
          club_id: string
          club_member_id?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          recipient_name?: string | null
          sent_at?: string | null
          status?: string
          target?: string | null
        }
        Update: {
          campaign_id?: string
          channel?: string
          club_id?: string
          club_member_id?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          recipient_name?: string | null
          sent_at?: string | null
          status?: string
          target?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comms_deliveries_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "comms_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_deliveries_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_email_attempts: {
        Row: {
          attempted_at: string
          campaign_id: string
          club_id: string
          club_member_id: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          campaign_id: string
          club_id: string
          club_member_id: string
        }
        Update: {
          attempted_at?: string
          campaign_id?: string
          club_id?: string
          club_member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comms_email_attempts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "comms_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_email_attempts_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_email_attempts_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_template_versions: {
        Row: {
          body: string
          channel: string
          content_sid: string | null
          created_at: string
          id: string
          subject: string
          template_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          channel: string
          content_sid?: string | null
          created_at?: string
          id?: string
          subject?: string
          template_id: string
          updated_at?: string
        }
        Update: {
          body?: string
          channel?: string
          content_sid?: string | null
          created_at?: string
          id?: string
          subject?: string
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comms_template_versions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "comms_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_templates: {
        Row: {
          action: NonNullable<Json>
          category: string
          club_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          secondary_action: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action?: NonNullable<Json>
          category?: string
          club_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          secondary_action?: Json | null
          updated_at?: string
        }
        Update: {
          action?: NonNullable<Json>
          category?: string
          club_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          secondary_action?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comms_templates_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      court_display_tokens: {
        Row: {
          club_id: string
          created_at: string
          created_by: string | null
          id: string
          revoked_at: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          revoked_at?: string | null
          token?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          revoked_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "court_display_tokens_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      court_reflow_log: {
        Row: {
          club_id: string | null
          created_at: string
          fixture_date: string | null
          from_court_id: number | null
          from_start_time: string | null
          id: string
          moved_id: string
          moved_kind: string
          reason: string | null
          source_id: string
          source_kind: string
          to_court_id: number | null
          to_start_time: string | null
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          created_at?: string
          fixture_date?: string | null
          from_court_id?: number | null
          from_start_time?: string | null
          id?: string
          moved_id: string
          moved_kind: string
          reason?: string | null
          source_id: string
          source_kind: string
          to_court_id?: number | null
          to_start_time?: string | null
        }
        Update: {
          club_id?: string | null
          created_at?: string
          fixture_date?: string | null
          from_court_id?: number | null
          from_start_time?: string | null
          id?: string
          moved_id?: string
          moved_kind?: string
          reason?: string | null
          source_id?: string
          source_kind?: string
          to_court_id?: number | null
          to_start_time?: string | null
        }
        Relationships: []
      }
      courts: {
        Row: {
          active: boolean
          arrival_check_enabled: boolean
          blocked_pair_fee_category_ids: string[]
          blocked_pair_under_age: number | null
          club_id: string | null
          fluss_device_id: string | null
          id: number
          is_external: boolean
          name: string
          relay_ble_mac: string | null
          relay_channel: number
          relay_device_id: string | null
          relay_server: string | null
          venue_name: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          arrival_check_enabled?: boolean
          blocked_pair_fee_category_ids?: string[]
          blocked_pair_under_age?: number | null
          club_id?: string | null
          fluss_device_id?: string | null
          id?: number
          is_external?: boolean
          name: string
          relay_ble_mac?: string | null
          relay_channel?: number
          relay_device_id?: string | null
          relay_server?: string | null
          venue_name?: string | null
        }
        Update: {
          active?: boolean
          arrival_check_enabled?: boolean
          blocked_pair_fee_category_ids?: string[]
          blocked_pair_under_age?: number | null
          club_id?: string | null
          fluss_device_id?: string | null
          id?: number
          is_external?: boolean
          name?: string
          relay_ble_mac?: string | null
          relay_channel?: number
          relay_device_id?: string | null
          relay_server?: string | null
          venue_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "courts_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      early_payment_bonuses: {
        Row: {
          amount: number
          club_id: string
          club_member_id: string
          credit_txn_id: string | null
          fee_amount: number
          fee_label: string
          fee_member_id: string
          fee_payment_id: string
          granted_at: string
          id: string
          journal_ref: string | null
          percent: number
          reversal_txn_id: string | null
          reversed_at: string | null
          season_year: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          club_id: string
          club_member_id: string
          credit_txn_id?: string | null
          fee_amount: number
          fee_label?: string
          fee_member_id: string
          fee_payment_id: string
          granted_at?: string
          id?: string
          journal_ref?: string | null
          percent: number
          reversal_txn_id?: string | null
          reversed_at?: string | null
          season_year: number
        }
        Update: {
          amount?: number
          club_id?: string
          club_member_id?: string
          credit_txn_id?: string | null
          fee_amount?: number
          fee_label?: string
          fee_member_id?: string
          fee_payment_id?: string
          granted_at?: string
          id?: string
          journal_ref?: string | null
          percent?: number
          reversal_txn_id?: string | null
          reversed_at?: string | null
          season_year?: number
        }
        Relationships: []
      }
      email_outbox: {
        Row: {
          attempts: number
          body: string
          cc_emails: string[] | null
          club_id: string
          club_member_id: string | null
          created_at: string
          created_by: string | null
          cta_label: string | null
          id: string
          kind: string
          last_error: string | null
          recipient_email: string
          recipient_name: string | null
          ref_id: string | null
          scheduled_for: string
          sent_at: string | null
          status: string
          subject: string
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body?: string
          cc_emails?: string[] | null
          club_id: string
          club_member_id?: string | null
          created_at?: string
          created_by?: string | null
          cta_label?: string | null
          id?: string
          kind?: string
          last_error?: string | null
          recipient_email: string
          recipient_name?: string | null
          ref_id?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          subject: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          attempts?: number
          body?: string
          cc_emails?: string[] | null
          club_id?: string
          club_member_id?: string | null
          created_at?: string
          created_by?: string | null
          cta_label?: string | null
          id?: string
          kind?: string
          last_error?: string | null
          recipient_email?: string
          recipient_name?: string | null
          ref_id?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          subject?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_outbox_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      email_outbox_state: {
        Row: {
          id: boolean
          lease_until: string | null
          paused: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          lease_until?: string | null
          paused?: boolean
          updated_at?: string
        }
        Update: {
          id?: boolean
          lease_until?: string | null
          paused?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          club_id: string | null
          context: Json | null
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          context?: Json | null
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          club_id?: string | null
          context?: Json | null
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          max_emails_per_hour: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          max_emails_per_hour?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          max_emails_per_hour?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      event_invitation_links: {
        Row: {
          club_id: string
          club_member_id: string
          created_at: string
          event_id: string
          expires_at: string
          guest_id: string | null
          instance_id: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          created_at?: string
          event_id: string
          expires_at: string
          guest_id?: string | null
          instance_id?: string | null
          token_hash: string
        }
        Update: {
          club_id?: string
          club_member_id?: string
          created_at?: string
          event_id?: string
          expires_at?: string
          guest_id?: string | null
          instance_id?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_invitation_links_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_invitation_links_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_invitation_links_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_invitation_links_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "club_event_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_invitation_links_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "club_event_instances"
            referencedColumns: ["id"]
          },
        ]
      }
      external_ids: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: string
          external_id: string
          id: string
          source_metadata: NonNullable<Json>
          source_system: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
          external_id: string
          id?: string
          source_metadata?: NonNullable<Json>
          source_system: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: string
          external_id?: string
          id?: string
          source_metadata?: NonNullable<Json>
          source_system?: string
          updated_at?: string
        }
        Relationships: []
      }
      external_league_divisions: {
        Row: {
          association_id: string
          created_at: string
          division_name: string
          external_division_id: string
          external_league_name: string | null
          fetched_at: string
          fixtures: NonNullable<Json>
          id: string
          season_year: number | null
          source: string
          standings: NonNullable<Json>
          updated_at: string
          weekly: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          association_id: string
          created_at?: string
          division_name: string
          external_division_id: string
          external_league_name?: string | null
          fetched_at?: string
          fixtures?: NonNullable<Json>
          id?: string
          season_year?: number | null
          source: string
          standings?: NonNullable<Json>
          updated_at?: string
          weekly?: NonNullable<Json>
        }
        Update: {
          association_id?: string
          created_at?: string
          division_name?: string
          external_division_id?: string
          external_league_name?: string | null
          fetched_at?: string
          fixtures?: NonNullable<Json>
          id?: string
          season_year?: number | null
          source?: string
          standings?: NonNullable<Json>
          updated_at?: string
          weekly?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "external_league_divisions_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "external_league_divisions_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_notice_dismissals: {
        Row: {
          dismissed_at: string
          notice_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          dismissed_at?: string
          notice_key: string
          user_id: string
        }
        Update: {
          dismissed_at?: string
          notice_key?: string
          user_id?: string
        }
        Relationships: []
      }
      fee_payments: {
        Row: {
          amount: number
          club_id: string | null
          created_at: string
          due_date: string | null
          fee_label: string
          fee_type: string
          id: string
          paid: boolean
          paid_at: string | null
          payment_method: string | null
          transaction_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          club_id?: string | null
          created_at?: string
          due_date?: string | null
          fee_label?: string
          fee_type?: string
          id?: string
          paid?: boolean
          paid_at?: string | null
          payment_method?: string | null
          transaction_id?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          club_id?: string | null
          created_at?: string
          due_date?: string | null
          fee_label?: string
          fee_type?: string
          id?: string
          paid?: boolean
          paid_at?: string | null
          payment_method?: string | null
          transaction_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_payments_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "member_credit_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_comments: {
        Row: {
          content: string
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_posts: {
        Row: {
          club_id: string | null
          content: string | null
          created_at: string
          id: string
          metadata: Json | null
          reference_id: string | null
          reference_type: string | null
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          content?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          reference_id?: string | null
          reference_type?: string | null
          type?: string
          user_id: string
        }
        Update: {
          club_id?: string | null
          content?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          reference_id?: string | null
          reference_type?: string | null
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      feed_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_reactions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      gobook_lights_topups: {
        Row: {
          amount: number
          cancellation_reason: string | null
          club_id: string
          club_member_id: string
          created_at: string
          created_by: string
          gobook_client_id: number
          gobook_payment_id: number | null
          gobook_status: string | null
          id: string
          last_error: string | null
          method: string
          reference: string
          reversal_journal_ref: string | null
          status: string
          transfer_journal_ref: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancellation_reason?: string | null
          club_id: string
          club_member_id: string
          created_at?: string
          created_by: string
          gobook_client_id: number
          gobook_payment_id?: number | null
          gobook_status?: string | null
          id?: string
          last_error?: string | null
          method: string
          reference: string
          reversal_journal_ref?: string | null
          status?: string
          transfer_journal_ref?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          cancellation_reason?: string | null
          club_id?: string
          club_member_id?: string
          created_at?: string
          created_by?: string
          gobook_client_id?: number
          gobook_payment_id?: number | null
          gobook_status?: string | null
          id?: string
          last_error?: string | null
          method?: string
          reference?: string
          reversal_journal_ref?: string | null
          status?: string
          transfer_journal_ref?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gobook_lights_topups_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gobook_lights_topups_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      help_center_case_actions: {
        Row: {
          action: string
          actor_user_id: string
          created_at: string
          event_id: string
          expected_revision: number
          id: number
          idempotency_key: string
          message_id: string | null
          request_hash: string
          result_revision: number
          result_status: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id: string
          created_at?: string
          event_id: string
          expected_revision: number
          id?: number
          idempotency_key: string
          message_id?: string | null
          request_hash: string
          result_revision: number
          result_status: string
          ticket_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string
          created_at?: string
          event_id?: string
          expected_revision?: number
          id?: number
          idempotency_key?: string
          message_id?: string | null
          request_hash?: string
          result_revision?: number
          result_status?: string
          ticket_id?: string
        }
        Relationships: []
      }
      help_center_feed_private: {
        Row: {
          created_at: string
          key: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          value: string
        }
        Update: {
          created_at?: string
          key?: string
          value?: string
        }
        Relationships: []
      }
      help_center_pilot_allowlist: {
        Row: {
          added_at: string
          added_by: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string
          ticket_id: string
        }
        Update: {
          added_at?: string
          added_by?: string
          ticket_id?: string
        }
        Relationships: []
      }
      help_center_ticket_outbox: {
        Row: {
          attempts: number
          correlation_id: string
          dead_at: string | null
          delivered_at: string | null
          enqueued_at: string
          event_id: string
          event_type: string
          held_at: string | null
          hold_reason: string | null
          id: number
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          revision: number
          status: string
          ticket_created_at: string
          ticket_id: string
          ticket_updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          correlation_id?: string
          dead_at?: string | null
          delivered_at?: string | null
          enqueued_at?: string
          event_id?: string
          event_type?: string
          held_at?: string | null
          hold_reason?: string | null
          id?: number
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          revision: number
          status: string
          ticket_created_at: string
          ticket_id: string
          ticket_updated_at: string
        }
        Update: {
          attempts?: number
          correlation_id?: string
          dead_at?: string | null
          delivered_at?: string | null
          enqueued_at?: string
          event_id?: string
          event_type?: string
          held_at?: string | null
          hold_reason?: string | null
          id?: number
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          revision?: number
          status?: string
          ticket_created_at?: string
          ticket_id?: string
          ticket_updated_at?: string
        }
        Relationships: []
      }
      help_videos: {
        Row: {
          category: string
          created_at: string
          description: string | null
          duration_seconds: number | null
          id: string
          is_active: boolean
          provider: string
          role_tag: string
          sort_order: number
          thumbnail_url: string | null
          title: string
          updated_at: string
          video_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          id?: string
          is_active?: boolean
          provider?: string
          role_tag?: string
          sort_order?: number
          thumbnail_url?: string | null
          title: string
          updated_at?: string
          video_id: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          id?: string
          is_active?: boolean
          provider?: string
          role_tag?: string
          sort_order?: number
          thumbnail_url?: string | null
          title?: string
          updated_at?: string
          video_id?: string
        }
        Relationships: []
      }
      impersonation_log: {
        Row: {
          admin_user_id: string
          club_id: string | null
          created_at: string
          id: string
          target_club_member_id: string | null
          target_user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_user_id: string
          club_id?: string | null
          created_at?: string
          id?: string
          target_club_member_id?: string | null
          target_user_id: string
        }
        Update: {
          admin_user_id?: string
          club_id?: string | null
          created_at?: string
          id?: string
          target_club_member_id?: string | null
          target_user_id?: string
        }
        Relationships: []
      }
      integrations_accounts: {
        Row: {
          connected_at: string
          display_name: string | null
          id: string
          provider: Database["public"]["Enums"]["integration_provider"]
          provider_user_id: string | null
          scopes: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connected_at?: string
          display_name?: string | null
          id?: string
          provider: Database["public"]["Enums"]["integration_provider"]
          provider_user_id?: string | null
          scopes?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          connected_at?: string
          display_name?: string | null
          id?: string
          provider?: Database["public"]["Enums"]["integration_provider"]
          provider_user_id?: string | null
          scopes?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      integrations_tokens: {
        Row: {
          access_token: string
          created_at: string
          expires_at: string | null
          id: string
          provider: Database["public"]["Enums"]["integration_provider"]
          raw: Json | null
          refresh_token: string | null
          token_type: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          created_at?: string
          expires_at?: string | null
          id?: string
          provider: Database["public"]["Enums"]["integration_provider"]
          raw?: Json | null
          refresh_token?: string | null
          token_type?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          provider?: Database["public"]["Enums"]["integration_provider"]
          raw?: Json | null
          refresh_token?: string | null
          token_type?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      invite_short_codes: {
        Row: {
          code: string
          created_at: string
          invite_token: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          invite_token: string
        }
        Update: {
          code?: string
          created_at?: string
          invite_token?: string
        }
        Relationships: []
      }
      junior_body_settings: {
        Row: {
          is_regional: boolean
          list_confirmed_at: string | null
          list_confirmed_by: string | null
          org_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          is_regional?: boolean
          list_confirmed_at?: string | null
          list_confirmed_by?: string | null
          org_id: string
          updated_at?: string
        }
        Update: {
          is_regional?: boolean
          list_confirmed_at?: string | null
          list_confirmed_by?: string | null
          org_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "junior_body_settings_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      junior_dob_links: {
        Row: {
          club_id: string
          club_member_id: string
          created_at: string
          expires_at: string
          person_id: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          created_at?: string
          expires_at: string
          person_id: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          club_id?: string
          club_member_id?: string
          created_at?: string
          expires_at?: string
          person_id?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "junior_dob_links_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_dob_links_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      junior_dob_reminders: {
        Row: {
          channel: string
          club_id: string
          club_member_id: string
          created_at: string
          error: string | null
          id: string
          person_id: string
          round: number
          status: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          club_id: string
          club_member_id: string
          created_at?: string
          error?: string | null
          id?: string
          person_id: string
          round: number
          status?: string
        }
        Update: {
          channel?: string
          club_id?: string
          club_member_id?: string
          created_at?: string
          error?: string | null
          id?: string
          person_id?: string
          round?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "junior_dob_reminders_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_dob_reminders_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      junior_family_invite_children: {
        Row: {
          child_name: string
          club_id: string | null
          club_member_id: string | null
          created_at: string
          date_of_birth: string | null
          decided_at: string | null
          existing_member_id: string | null
          gender: string | null
          id: string
          invite_id: string
          missing_club_name: string | null
          missing_club_town: string | null
          own_login_email: string | null
          request_id: string | null
          stated_age_group: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          child_name: string
          club_id?: string | null
          club_member_id?: string | null
          created_at?: string
          date_of_birth?: string | null
          decided_at?: string | null
          existing_member_id?: string | null
          gender?: string | null
          id?: string
          invite_id: string
          missing_club_name?: string | null
          missing_club_town?: string | null
          own_login_email?: string | null
          request_id?: string | null
          stated_age_group?: string | null
          status?: string
        }
        Update: {
          child_name?: string
          club_id?: string | null
          club_member_id?: string | null
          created_at?: string
          date_of_birth?: string | null
          decided_at?: string | null
          existing_member_id?: string | null
          gender?: string | null
          id?: string
          invite_id?: string
          missing_club_name?: string | null
          missing_club_town?: string | null
          own_login_email?: string | null
          request_id?: string | null
          stated_age_group?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "junior_family_invite_children_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_family_invite_children_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_family_invite_children_existing_member_id_fkey"
            columns: ["existing_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_family_invite_children_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "junior_family_invites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_family_invite_children_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "junior_reg_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      junior_family_invites: {
        Row: {
          created_at: string
          created_by: string | null
          email_sent_at: string | null
          email_sent_to: string | null
          expires_at: string
          id: string
          note: string | null
          org_id: string
          parent_email: string | null
          parent_name: string | null
          parent_phone: string | null
          revoked_at: string | null
          token_hash: string
          whatsapp_sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email_sent_at?: string | null
          email_sent_to?: string | null
          expires_at?: string
          id?: string
          note?: string | null
          org_id: string
          parent_email?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          revoked_at?: string | null
          token_hash: string
          whatsapp_sent_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email_sent_at?: string | null
          email_sent_to?: string | null
          expires_at?: string
          id?: string
          note?: string | null
          org_id?: string
          parent_email?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          revoked_at?: string | null
          token_hash?: string
          whatsapp_sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "junior_family_invites_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      junior_group_placements: {
        Row: {
          age_group: string | null
          gender_group: string | null
          person_id: string
          set_at: string
          set_by: string | null
          set_club_id: string | null
          set_org_id: string | null
        }
        ComputedFields: never
        Insert: {
          age_group?: string | null
          gender_group?: string | null
          person_id: string
          set_at?: string
          set_by?: string | null
          set_club_id?: string | null
          set_org_id?: string | null
        }
        Update: {
          age_group?: string | null
          gender_group?: string | null
          person_id?: string
          set_at?: string
          set_by?: string | null
          set_club_id?: string | null
          set_org_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "junior_group_placements_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_group_placements_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      junior_guardians: {
        Row: {
          club_member_id: string
          created_at: string
          guardian_user_id: string
          id: string
          invite_id: string | null
        }
        ComputedFields: never
        Insert: {
          club_member_id: string
          created_at?: string
          guardian_user_id: string
          id?: string
          invite_id?: string | null
        }
        Update: {
          club_member_id?: string
          created_at?: string
          guardian_user_id?: string
          id?: string
          invite_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "junior_guardians_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_guardians_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "junior_family_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      junior_player_status: {
        Row: {
          admin_set_at: string | null
          admin_set_by: string | null
          admin_state: string | null
          evidence_checked_at: string | null
          last_junior_event_on: string | null
          person_id: string
          removed_from_list: boolean
          sportyhq_age_group: string | null
          sportyhq_event: string | null
          sportyhq_section: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_set_at?: string | null
          admin_set_by?: string | null
          admin_state?: string | null
          evidence_checked_at?: string | null
          last_junior_event_on?: string | null
          person_id: string
          removed_from_list?: boolean
          sportyhq_age_group?: string | null
          sportyhq_event?: string | null
          sportyhq_section?: string | null
          updated_at?: string
        }
        Update: {
          admin_set_at?: string | null
          admin_set_by?: string | null
          admin_state?: string | null
          evidence_checked_at?: string | null
          last_junior_event_on?: string | null
          person_id?: string
          removed_from_list?: boolean
          sportyhq_age_group?: string | null
          sportyhq_event?: string | null
          sportyhq_section?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "junior_player_status_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_player_status_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      junior_province_choices: {
        Row: {
          chosen_by: string | null
          created_at: string
          id: string
          person_id: string
          provincial_org_id: string
          season_year: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chosen_by?: string | null
          created_at?: string
          id?: string
          person_id: string
          provincial_org_id: string
          season_year: number
          updated_at?: string
        }
        Update: {
          chosen_by?: string | null
          created_at?: string
          id?: string
          person_id?: string
          provincial_org_id?: string
          season_year?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "junior_province_choices_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_province_choices_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_province_choices_provincial_org_id_fkey"
            columns: ["provincial_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      junior_reg_links: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          id: string
          org_id: string
          revoked_at: string | null
          revoked_by: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          org_id: string
          revoked_at?: string | null
          revoked_by?: string | null
          token: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          org_id?: string
          revoked_at?: string | null
          revoked_by?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "junior_reg_links_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      junior_reg_requests: {
        Row: {
          club_id: string | null
          club_member_id: string | null
          consent_at: string | null
          consent_decided_at: string | null
          consent_expires_at: string | null
          consent_sent_at: string | null
          consent_signed_name: string | null
          consent_status: string
          consent_token_hash: string | null
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string
          date_of_birth: string | null
          decided_at: string | null
          decided_by: string | null
          decline_reason: string | null
          filled_by: string | null
          gender: string | null
          id: string
          junior_name: string | null
          kind: string
          link_id: string | null
          missing_club_name: string | null
          missing_club_town: string | null
          nsa_number: string | null
          org_id: string
          parent_email: string | null
          parent_name: string | null
          parent_phone: string | null
          requester_user_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          club_member_id?: string | null
          consent_at?: string | null
          consent_decided_at?: string | null
          consent_expires_at?: string | null
          consent_sent_at?: string | null
          consent_signed_name?: string | null
          consent_status?: string
          consent_token_hash?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          date_of_birth?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decline_reason?: string | null
          filled_by?: string | null
          gender?: string | null
          id?: string
          junior_name?: string | null
          kind: string
          link_id?: string | null
          missing_club_name?: string | null
          missing_club_town?: string | null
          nsa_number?: string | null
          org_id: string
          parent_email?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          requester_user_id?: string | null
          status?: string
        }
        Update: {
          club_id?: string | null
          club_member_id?: string | null
          consent_at?: string | null
          consent_decided_at?: string | null
          consent_expires_at?: string | null
          consent_sent_at?: string | null
          consent_signed_name?: string | null
          consent_status?: string
          consent_token_hash?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          date_of_birth?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decline_reason?: string | null
          filled_by?: string | null
          gender?: string | null
          id?: string
          junior_name?: string | null
          kind?: string
          link_id?: string | null
          missing_club_name?: string | null
          missing_club_town?: string | null
          nsa_number?: string | null
          org_id?: string
          parent_email?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          requester_user_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "junior_reg_requests_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_reg_requests_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_reg_requests_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "junior_reg_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "junior_reg_requests_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      ladder_adjustment_log: {
        Row: {
          applied_at: string
          applied_by: string | null
          association_id: string | null
          batch_id: string
          club_id: string
          club_member_id: string
          fixture_id: string | null
          id: string
          new_position: number
          old_position: number | null
          reason: string
          round_id: string | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          applied_by?: string | null
          association_id?: string | null
          batch_id: string
          club_id: string
          club_member_id: string
          fixture_id?: string | null
          id?: string
          new_position: number
          old_position?: number | null
          reason: string
          round_id?: string | null
        }
        Update: {
          applied_at?: string
          applied_by?: string | null
          association_id?: string | null
          batch_id?: string
          club_id?: string
          club_member_id?: string
          fixture_id?: string | null
          id?: string
          new_position?: number
          old_position?: number | null
          reason?: string
          round_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ladder_adjustment_log_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "ladder_adjustment_log_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ladder_adjustment_log_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ladder_adjustment_log_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      ladder_configs: {
        Row: {
          accept_deadline_hours: number
          activated_at: string | null
          active_only: boolean
          affects_club_ranking: boolean
          challenge_approval: string
          challenge_levels_up: number
          club_id: string
          club_league_approval: string
          complete_deadline_days: number
          created_at: string
          format: string
          game_effects: Json | null
          id: string
          is_active: boolean
          ladder_auto_apply: boolean
          ladder_from_challenges: boolean
          ladder_from_leagues: boolean
          ladder_from_system_leagues: boolean
          ladder_from_tournaments: boolean
          league_movement_policy: string | null
          legacy_points_awarding: boolean
          max_active_incoming: number
          max_active_outgoing: number
          movement_policy: string
          pyramid_allow_same_row: boolean
          pyramid_row_sizes: Json | null
          ranking_auto_approve: boolean
          ranking_mirror_margin: number
          ranking_sync_mode: string
          rating_bottom: number
          rating_enabled: boolean
          rating_from_challenges: boolean
          rating_from_league_singles: boolean
          rating_from_tournament_doubles: boolean
          rating_from_tournament_singles: boolean
          rating_provisional_results: number
          rating_seeded_final: boolean
          rating_top: number
          rematch_cooldown_days: number
          system_league_approval: string
          tournament_approval: string
          tournament_movement_policy: string | null
          unranked_entry_approval: string
          unranked_entry_mode: string
          unranked_entry_results: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accept_deadline_hours?: number
          activated_at?: string | null
          active_only?: boolean
          affects_club_ranking?: boolean
          challenge_approval?: string
          challenge_levels_up?: number
          club_id: string
          club_league_approval?: string
          complete_deadline_days?: number
          created_at?: string
          format?: string
          game_effects?: Json | null
          id?: string
          is_active?: boolean
          ladder_auto_apply?: boolean
          ladder_from_challenges?: boolean
          ladder_from_leagues?: boolean
          ladder_from_system_leagues?: boolean
          ladder_from_tournaments?: boolean
          league_movement_policy?: string | null
          legacy_points_awarding?: boolean
          max_active_incoming?: number
          max_active_outgoing?: number
          movement_policy?: string
          pyramid_allow_same_row?: boolean
          pyramid_row_sizes?: Json | null
          ranking_auto_approve?: boolean
          ranking_mirror_margin?: number
          ranking_sync_mode?: string
          rating_bottom?: number
          rating_enabled?: boolean
          rating_from_challenges?: boolean
          rating_from_league_singles?: boolean
          rating_from_tournament_doubles?: boolean
          rating_from_tournament_singles?: boolean
          rating_provisional_results?: number
          rating_seeded_final?: boolean
          rating_top?: number
          rematch_cooldown_days?: number
          system_league_approval?: string
          tournament_approval?: string
          tournament_movement_policy?: string | null
          unranked_entry_approval?: string
          unranked_entry_mode?: string
          unranked_entry_results?: number
          updated_at?: string
        }
        Update: {
          accept_deadline_hours?: number
          activated_at?: string | null
          active_only?: boolean
          affects_club_ranking?: boolean
          challenge_approval?: string
          challenge_levels_up?: number
          club_id?: string
          club_league_approval?: string
          complete_deadline_days?: number
          created_at?: string
          format?: string
          game_effects?: Json | null
          id?: string
          is_active?: boolean
          ladder_auto_apply?: boolean
          ladder_from_challenges?: boolean
          ladder_from_leagues?: boolean
          ladder_from_system_leagues?: boolean
          ladder_from_tournaments?: boolean
          league_movement_policy?: string | null
          legacy_points_awarding?: boolean
          max_active_incoming?: number
          max_active_outgoing?: number
          movement_policy?: string
          pyramid_allow_same_row?: boolean
          pyramid_row_sizes?: Json | null
          ranking_auto_approve?: boolean
          ranking_mirror_margin?: number
          ranking_sync_mode?: string
          rating_bottom?: number
          rating_enabled?: boolean
          rating_from_challenges?: boolean
          rating_from_league_singles?: boolean
          rating_from_tournament_doubles?: boolean
          rating_from_tournament_singles?: boolean
          rating_provisional_results?: number
          rating_seeded_final?: boolean
          rating_top?: number
          rematch_cooldown_days?: number
          system_league_approval?: string
          tournament_approval?: string
          tournament_movement_policy?: string | null
          unranked_entry_approval?: string
          unranked_entry_mode?: string
          unranked_entry_results?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ladder_configs_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      ladder_moves_pending: {
        Row: {
          club_id: string
          created_at: string
          id: string
          loser_member_id: string
          loser_position: number | null
          movement: string
          reviewed_at: string | null
          reviewed_by: string | null
          source: string | null
          source_id: string | null
          status: string
          updated_at: string
          winner_member_id: string
          winner_position: number | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          loser_member_id: string
          loser_position?: number | null
          movement?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string | null
          source_id?: string | null
          status?: string
          updated_at?: string
          winner_member_id: string
          winner_position?: number | null
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          loser_member_id?: string
          loser_position?: number | null
          movement?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string | null
          source_id?: string | null
          status?: string
          updated_at?: string
          winner_member_id?: string
          winner_position?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ladder_moves_pending_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ladder_moves_pending_loser_member_id_fkey"
            columns: ["loser_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ladder_moves_pending_winner_member_id_fkey"
            columns: ["winner_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      league_association_national_bodies: {
        Row: {
          active: boolean
          created_at: string
          id: string
          league_association_id: string
          national_body_fee_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          league_association_id: string
          national_body_fee_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          league_association_id?: string
          national_body_fee_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_association_national_bodies_league_association_id_fkey"
            columns: ["league_association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "league_association_national_bodies_league_association_id_fkey"
            columns: ["league_association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_association_national_bodies_national_body_fee_id_fkey"
            columns: ["national_body_fee_id"]
            isOneToOne: false
            referencedRelation: "national_body_fees"
            referencedColumns: ["id"]
          },
        ]
      }
      league_associations: {
        Row: {
          abbreviation: string | null
          active: boolean
          affects_ladder: boolean
          category: string | null
          club_id: string
          contact_email: string | null
          contact_phone: string | null
          created_at: string
          debit_order_eligible: boolean
          debit_order_rail: string
          discipline: string
          due_day: number
          external_club_id: string | null
          external_source: string | null
          fee_annual: number | null
          fee_annual_ladies: number | null
          fee_class: string
          fee_due_month: number | null
          fee_invoice_timing: string
          fee_payable_to: string | null
          fee_payment_details: string | null
          fill_up_leagues_enabled: boolean | null
          id: string
          members_pay_directly: boolean
          name: string
          platform_association_id: string | null
          pro_rate: boolean
          rate_season_year: number | null
          require_mixed_pair: boolean
          scope: string
          tenant_association_id: string | null
          updated_at: string
          website: string | null
          week_start_dow: number | null
        }
        ComputedFields: never
        Insert: {
          abbreviation?: string | null
          active?: boolean
          affects_ladder?: boolean
          category?: string | null
          club_id: string
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          debit_order_eligible?: boolean
          debit_order_rail?: string
          discipline?: string
          due_day?: number
          external_club_id?: string | null
          external_source?: string | null
          fee_annual?: number | null
          fee_annual_ladies?: number | null
          fee_class?: string
          fee_due_month?: number | null
          fee_invoice_timing?: string
          fee_payable_to?: string | null
          fee_payment_details?: string | null
          fill_up_leagues_enabled?: boolean | null
          id?: string
          members_pay_directly?: boolean
          name: string
          platform_association_id?: string | null
          pro_rate?: boolean
          rate_season_year?: number | null
          require_mixed_pair?: boolean
          scope?: string
          tenant_association_id?: string | null
          updated_at?: string
          website?: string | null
          week_start_dow?: number | null
        }
        Update: {
          abbreviation?: string | null
          active?: boolean
          affects_ladder?: boolean
          category?: string | null
          club_id?: string
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          debit_order_eligible?: boolean
          debit_order_rail?: string
          discipline?: string
          due_day?: number
          external_club_id?: string | null
          external_source?: string | null
          fee_annual?: number | null
          fee_annual_ladies?: number | null
          fee_class?: string
          fee_due_month?: number | null
          fee_invoice_timing?: string
          fee_payable_to?: string | null
          fee_payment_details?: string | null
          fill_up_leagues_enabled?: boolean | null
          id?: string
          members_pay_directly?: boolean
          name?: string
          platform_association_id?: string | null
          pro_rate?: boolean
          rate_season_year?: number | null
          require_mixed_pair?: boolean
          scope?: string
          tenant_association_id?: string | null
          updated_at?: string
          website?: string | null
          week_start_dow?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "league_associations_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_associations_platform_association_id_fkey"
            columns: ["platform_association_id"]
            isOneToOne: false
            referencedRelation: "platform_league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_associations_tenant_association_id_fkey"
            columns: ["tenant_association_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      league_fixture_lineups: {
        Row: {
          assigned_by: string | null
          club_id: string
          club_member_id: string
          created_at: string
          fixture_id: string
          id: string
          league_id: string
          pair_id: string | null
          partner_member_id: string | null
          position: number
          rubber_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          club_id: string
          club_member_id: string
          created_at?: string
          fixture_id: string
          id?: string
          league_id: string
          pair_id?: string | null
          partner_member_id?: string | null
          position: number
          rubber_type?: string
          updated_at?: string
        }
        Update: {
          assigned_by?: string | null
          club_id?: string
          club_member_id?: string
          created_at?: string
          fixture_id?: string
          id?: string
          league_id?: string
          pair_id?: string | null
          partner_member_id?: string | null
          position?: number
          rubber_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_fixture_lineups_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixture_lineups_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixture_lineups_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixture_lineups_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "platform_league_fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixture_lineups_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixture_lineups_pair_id_fkey"
            columns: ["pair_id"]
            isOneToOne: false
            referencedRelation: "league_team_pairs"
            referencedColumns: ["id"]
          },
        ]
      }
      league_fixture_penalties: {
        Row: {
          club_id: string | null
          fixture_id: string
          id: string
          league_id: string | null
          nsa_team_id: number | null
          penalty_points: number
          reasons: NonNullable<Json>
          scraped_at: string
          team_name: string | null
          team_side: string
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          fixture_id: string
          id?: string
          league_id?: string | null
          nsa_team_id?: number | null
          penalty_points?: number
          reasons?: NonNullable<Json>
          scraped_at?: string
          team_name?: string | null
          team_side: string
        }
        Update: {
          club_id?: string | null
          fixture_id?: string
          id?: string
          league_id?: string | null
          nsa_team_id?: number | null
          penalty_points?: number
          reasons?: NonNullable<Json>
          scraped_at?: string
          team_name?: string | null
          team_side?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_fixture_penalties_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixture_penalties_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
        ]
      }
      league_fixture_results: {
        Row: {
          away_bonus_points: number
          away_captain_signature: string | null
          away_penalty_points: number
          away_total_games: number
          away_total_points: number
          created_at: string
          fixture_id: string
          home_bonus_points: number
          home_captain_signature: string | null
          home_penalty_points: number
          home_total_games: number
          home_total_points: number
          id: string
          lineup_confirmed_at: string | null
          lineup_confirmed_by: string | null
          match_format: Json | null
          status: string
          submitted_at: string | null
          submitted_by: string | null
          totals_locked: boolean
          updated_at: string
          winner: string | null
        }
        ComputedFields: never
        Insert: {
          away_bonus_points?: number
          away_captain_signature?: string | null
          away_penalty_points?: number
          away_total_games?: number
          away_total_points?: number
          created_at?: string
          fixture_id: string
          home_bonus_points?: number
          home_captain_signature?: string | null
          home_penalty_points?: number
          home_total_games?: number
          home_total_points?: number
          id?: string
          lineup_confirmed_at?: string | null
          lineup_confirmed_by?: string | null
          match_format?: Json | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          totals_locked?: boolean
          updated_at?: string
          winner?: string | null
        }
        Update: {
          away_bonus_points?: number
          away_captain_signature?: string | null
          away_penalty_points?: number
          away_total_games?: number
          away_total_points?: number
          created_at?: string
          fixture_id?: string
          home_bonus_points?: number
          home_captain_signature?: string | null
          home_penalty_points?: number
          home_total_games?: number
          home_total_points?: number
          id?: string
          lineup_confirmed_at?: string | null
          lineup_confirmed_by?: string | null
          match_format?: Json | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          totals_locked?: boolean
          updated_at?: string
          winner?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "league_fixture_results_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: true
            referencedRelation: "platform_league_fixtures"
            referencedColumns: ["id"]
          },
        ]
      }
      league_marker_locks: {
        Row: {
          acquired_at: string
          fixture_id: string
          heartbeat_at: string
          id: string
          position: number
          user_id: string
          user_name: string
        }
        ComputedFields: never
        Insert: {
          acquired_at?: string
          fixture_id: string
          heartbeat_at?: string
          id?: string
          position: number
          user_id: string
          user_name: string
        }
        Update: {
          acquired_at?: string
          fixture_id?: string
          heartbeat_at?: string
          id?: string
          position?: number
          user_id?: string
          user_name?: string
        }
        Relationships: []
      }
      league_match_results: {
        Row: {
          away_games_won: number
          away_lineup_explicit: boolean | null
          away_player_code: string | null
          away_player_member_id: string | null
          away_player_name: string | null
          away_player2_code: string | null
          away_player2_member_id: string | null
          away_player2_name: string | null
          created_at: string
          current_game: Json | null
          fixture_id: string
          forfeit_side: string | null
          game_scores: Json | null
          home_games_won: number
          home_lineup_explicit: boolean | null
          home_player_code: string | null
          home_player_member_id: string | null
          home_player_name: string | null
          home_player2_code: string | null
          home_player2_member_id: string | null
          home_player2_name: string | null
          id: string
          is_forfeit: boolean
          lineup_set_at: string | null
          lineup_set_by: string | null
          participants_locked_at: string | null
          position: number
          rubber_type: string
          updated_at: string
          winner: string | null
        }
        ComputedFields: never
        Insert: {
          away_games_won?: number
          away_lineup_explicit?: boolean | null
          away_player_code?: string | null
          away_player_member_id?: string | null
          away_player_name?: string | null
          away_player2_code?: string | null
          away_player2_member_id?: string | null
          away_player2_name?: string | null
          created_at?: string
          current_game?: Json | null
          fixture_id: string
          forfeit_side?: string | null
          game_scores?: Json | null
          home_games_won?: number
          home_lineup_explicit?: boolean | null
          home_player_code?: string | null
          home_player_member_id?: string | null
          home_player_name?: string | null
          home_player2_code?: string | null
          home_player2_member_id?: string | null
          home_player2_name?: string | null
          id?: string
          is_forfeit?: boolean
          lineup_set_at?: string | null
          lineup_set_by?: string | null
          participants_locked_at?: string | null
          position: number
          rubber_type?: string
          updated_at?: string
          winner?: string | null
        }
        Update: {
          away_games_won?: number
          away_lineup_explicit?: boolean | null
          away_player_code?: string | null
          away_player_member_id?: string | null
          away_player_name?: string | null
          away_player2_code?: string | null
          away_player2_member_id?: string | null
          away_player2_name?: string | null
          created_at?: string
          current_game?: Json | null
          fixture_id?: string
          forfeit_side?: string | null
          game_scores?: Json | null
          home_games_won?: number
          home_lineup_explicit?: boolean | null
          home_player_code?: string | null
          home_player_member_id?: string | null
          home_player_name?: string | null
          home_player2_code?: string | null
          home_player2_member_id?: string | null
          home_player2_name?: string | null
          id?: string
          is_forfeit?: boolean
          lineup_set_at?: string | null
          lineup_set_by?: string | null
          participants_locked_at?: string | null
          position?: number
          rubber_type?: string
          updated_at?: string
          winner?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "league_match_results_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "platform_league_fixtures"
            referencedColumns: ["id"]
          },
        ]
      }
      league_participant_corrections: {
        Row: {
          corrected_by: string | null
          created_at: string
          fixture_id: string
          id: string
          new_player_code: string | null
          new_player_name: string | null
          old_player_code: string | null
          old_player_name: string | null
          position: number
          reason: string | null
          side: string
        }
        ComputedFields: never
        Insert: {
          corrected_by?: string | null
          created_at?: string
          fixture_id: string
          id?: string
          new_player_code?: string | null
          new_player_name?: string | null
          old_player_code?: string | null
          old_player_name?: string | null
          position: number
          reason?: string | null
          side: string
        }
        Update: {
          corrected_by?: string | null
          created_at?: string
          fixture_id?: string
          id?: string
          new_player_code?: string | null
          new_player_name?: string | null
          old_player_code?: string | null
          old_player_name?: string | null
          position?: number
          reason?: string | null
          side?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_participant_corrections_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "platform_league_fixtures"
            referencedColumns: ["id"]
          },
        ]
      }
      league_penalty_rules: {
        Row: {
          association_id: string
          created_at: string
          created_by: string | null
          default_points: number
          description: string | null
          id: string
          is_active: boolean
          name: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          association_id: string
          created_at?: string
          created_by?: string | null
          default_points: number
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          association_id?: string
          created_at?: string
          created_by?: string | null
          default_points?: number
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "league_penalty_rules_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "league_penalty_rules_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
        ]
      }
      league_reserve_players: {
        Row: {
          association_id: string
          club_id: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          member_id: string
          rank: number
          season_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          association_id: string
          club_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          member_id: string
          rank?: number
          season_id?: string | null
          updated_at?: string
        }
        Update: {
          association_id?: string
          club_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          member_id?: string
          rank?: number
          season_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_reserve_players_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_reserve_players_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      league_rounds: {
        Row: {
          association_id: string
          auto_create_bookings: boolean
          club_id: string
          court_ids: number[]
          created_at: string
          created_by: string | null
          end_date: string | null
          end_time: string
          id: string
          name: string
          notes: string | null
          play_dows: number[]
          round_date: string
          round_number: number
          season_id: string | null
          skip_dates: string[]
          slot_minutes: number
          start_time: string
          status: string
          updated_at: string
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          association_id: string
          auto_create_bookings?: boolean
          club_id: string
          court_ids?: number[]
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          end_time?: string
          id?: string
          name: string
          notes?: string | null
          play_dows?: number[]
          round_date: string
          round_number: number
          season_id?: string | null
          skip_dates?: string[]
          slot_minutes?: number
          start_time?: string
          status?: string
          updated_at?: string
          venue_name?: string
        }
        Update: {
          association_id?: string
          auto_create_bookings?: boolean
          club_id?: string
          court_ids?: number[]
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          end_time?: string
          id?: string
          name?: string
          notes?: string | null
          play_dows?: number[]
          round_date?: string
          round_number?: number
          season_id?: string | null
          skip_dates?: string[]
          slot_minutes?: number
          start_time?: string
          status?: string
          updated_at?: string
          venue_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_rounds_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "league_rounds_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_rounds_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_rounds_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      league_rules: {
        Row: {
          allow_dual_participation: boolean
          allow_multi_fixture_per_night: boolean
          allow_multi_team_registration: boolean
          association_id: string | null
          bonus_points_mode: string
          bonus_points_value: number
          club_id: string | null
          created_at: string
          cross_gender_league_play_allowed: boolean
          cross_gender_subs_allowed: boolean
          doubles_rubbers: number | null
          doubles_serving_method: string | null
          enforce_sub_rules: boolean
          fill_up_leagues_enabled: boolean
          forfeit_allowed: boolean
          games_format: string
          id: string
          league_id: string | null
          let_stroke_enabled: boolean
          marker_must_be_qualified: boolean
          marker_required: boolean
          max_position_movement_per_week: number | null
          max_timeouts_per_player: number
          notes: string | null
          original_player_bonus_enabled: boolean
          original_player_bonus_value: number
          pairing_policy: string
          points_per_game: number | null
          reserve_mode: string
          reserves_per_team: number | null
          share_bonus_on_tie: boolean
          singles_rubbers: number | null
          sub_direction: string
          sub_from_bye_team: boolean
          sub_from_reserves: boolean
          sub_rank_rule: string
          team_size: number
          team_size_mode: string
          team_win_bonus_enabled: boolean
          team_win_bonus_value: number
          tiebreak_at: number | null
          tiebreak_method: string
          updated_at: string
          win_by: number
        }
        ComputedFields: never
        Insert: {
          allow_dual_participation?: boolean
          allow_multi_fixture_per_night?: boolean
          allow_multi_team_registration?: boolean
          association_id?: string | null
          bonus_points_mode?: string
          bonus_points_value?: number
          club_id?: string | null
          created_at?: string
          cross_gender_league_play_allowed?: boolean
          cross_gender_subs_allowed?: boolean
          doubles_rubbers?: number | null
          doubles_serving_method?: string | null
          enforce_sub_rules?: boolean
          fill_up_leagues_enabled?: boolean
          forfeit_allowed?: boolean
          games_format?: string
          id?: string
          league_id?: string | null
          let_stroke_enabled?: boolean
          marker_must_be_qualified?: boolean
          marker_required?: boolean
          max_position_movement_per_week?: number | null
          max_timeouts_per_player?: number
          notes?: string | null
          original_player_bonus_enabled?: boolean
          original_player_bonus_value?: number
          pairing_policy?: string
          points_per_game?: number | null
          reserve_mode?: string
          reserves_per_team?: number | null
          share_bonus_on_tie?: boolean
          singles_rubbers?: number | null
          sub_direction?: string
          sub_from_bye_team?: boolean
          sub_from_reserves?: boolean
          sub_rank_rule?: string
          team_size?: number
          team_size_mode?: string
          team_win_bonus_enabled?: boolean
          team_win_bonus_value?: number
          tiebreak_at?: number | null
          tiebreak_method?: string
          updated_at?: string
          win_by?: number
        }
        Update: {
          allow_dual_participation?: boolean
          allow_multi_fixture_per_night?: boolean
          allow_multi_team_registration?: boolean
          association_id?: string | null
          bonus_points_mode?: string
          bonus_points_value?: number
          club_id?: string | null
          created_at?: string
          cross_gender_league_play_allowed?: boolean
          cross_gender_subs_allowed?: boolean
          doubles_rubbers?: number | null
          doubles_serving_method?: string | null
          enforce_sub_rules?: boolean
          fill_up_leagues_enabled?: boolean
          forfeit_allowed?: boolean
          games_format?: string
          id?: string
          league_id?: string | null
          let_stroke_enabled?: boolean
          marker_must_be_qualified?: boolean
          marker_required?: boolean
          max_position_movement_per_week?: number | null
          max_timeouts_per_player?: number
          notes?: string | null
          original_player_bonus_enabled?: boolean
          original_player_bonus_value?: number
          pairing_policy?: string
          points_per_game?: number | null
          reserve_mode?: string
          reserves_per_team?: number | null
          share_bonus_on_tie?: boolean
          singles_rubbers?: number | null
          sub_direction?: string
          sub_from_bye_team?: boolean
          sub_from_reserves?: boolean
          sub_rank_rule?: string
          team_size?: number
          team_size_mode?: string
          team_win_bonus_enabled?: boolean
          team_win_bonus_value?: number
          tiebreak_at?: number | null
          tiebreak_method?: string
          updated_at?: string
          win_by?: number
        }
        Relationships: [
          {
            foreignKeyName: "league_rules_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_rules_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: true
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
        ]
      }
      league_seasons: {
        Row: {
          association_id: string | null
          club_id: string | null
          created_at: string
          ends_on: string | null
          id: string
          is_current: boolean
          label: string
          platform_association_id: string | null
          season_year: number
          starts_on: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          association_id?: string | null
          club_id?: string | null
          created_at?: string
          ends_on?: string | null
          id?: string
          is_current?: boolean
          label: string
          platform_association_id?: string | null
          season_year: number
          starts_on?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          association_id?: string | null
          club_id?: string | null
          created_at?: string
          ends_on?: string | null
          id?: string
          is_current?: boolean
          label?: string
          platform_association_id?: string | null
          season_year?: number
          starts_on?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_seasons_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "league_seasons_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_seasons_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_seasons_platform_association_id_fkey"
            columns: ["platform_association_id"]
            isOneToOne: false
            referencedRelation: "platform_league_associations"
            referencedColumns: ["id"]
          },
        ]
      }
      league_team_pairs: {
        Row: {
          club_id: string
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          id: string
          is_active: boolean
          league_id: string
          pair_label: string | null
          pair_order: number | null
          player_one_member_id: string
          player_two_member_id: string
          season_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          is_active?: boolean
          league_id: string
          pair_label?: string | null
          pair_order?: number | null
          player_one_member_id: string
          player_two_member_id: string
          season_id?: string | null
          updated_at?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          is_active?: boolean
          league_id?: string
          pair_label?: string | null
          pair_order?: number | null
          player_one_member_id?: string
          player_two_member_id?: string
          season_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_team_pairs_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_team_pairs_player_one_member_id_fkey"
            columns: ["player_one_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_team_pairs_player_two_member_id_fkey"
            columns: ["player_two_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_team_pairs_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      league_team_penalties: {
        Row: {
          applied_at: string
          applied_by: string
          association_id: string
          effective_date: string
          fixture_id: string | null
          id: string
          points: number
          reason: string | null
          reversal_reason: string | null
          reversed_at: string | null
          reversed_by: string | null
          rule_id: string | null
          rule_name: string
          season_id: string | null
          season_year: number
          team_code: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          applied_by: string
          association_id: string
          effective_date: string
          fixture_id?: string | null
          id?: string
          points: number
          reason?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          rule_id?: string | null
          rule_name: string
          season_id?: string | null
          season_year: number
          team_code: string
        }
        Update: {
          applied_at?: string
          applied_by?: string
          association_id?: string
          effective_date?: string
          fixture_id?: string | null
          id?: string
          points?: number
          reason?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          rule_id?: string | null
          rule_name?: string
          season_id?: string | null
          season_year?: number
          team_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_team_penalties_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "league_team_penalties_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_team_penalties_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "platform_league_fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_team_penalties_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "league_penalty_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_team_penalties_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      league_week_availability: {
        Row: {
          club_id: string
          club_member_id: string
          created_at: string
          id: string
          marked_by: string | null
          week_start_date: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          created_at?: string
          id?: string
          marked_by?: string | null
          week_start_date: string
        }
        Update: {
          club_id?: string
          club_member_id?: string
          created_at?: string
          id?: string
          marked_by?: string | null
          week_start_date?: string
        }
        Relationships: []
      }
      league_week_lineups: {
        Row: {
          club_id: string
          club_member_id: string
          created_at: string
          created_by: string | null
          guest_from_league_id: string | null
          id: string
          is_guest: boolean
          league_id: string
          position: number
          updated_at: string
          week_start_date: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          created_at?: string
          created_by?: string | null
          guest_from_league_id?: string | null
          id?: string
          is_guest?: boolean
          league_id: string
          position: number
          updated_at?: string
          week_start_date: string
        }
        Update: {
          club_id?: string
          club_member_id?: string
          created_at?: string
          created_by?: string | null
          guest_from_league_id?: string | null
          id?: string
          is_guest?: boolean
          league_id?: string
          position?: number
          updated_at?: string
          week_start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_week_lineups_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_week_lineups_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      league_week_player_status: {
        Row: {
          cascaded_from_league_id: string | null
          club_id: string
          club_member_id: string
          created_at: string
          id: string
          league_id: string
          notes: string | null
          status: string
          updated_at: string
          updated_by: string | null
          week_start_date: string
        }
        ComputedFields: never
        Insert: {
          cascaded_from_league_id?: string | null
          club_id: string
          club_member_id: string
          created_at?: string
          id?: string
          league_id: string
          notes?: string | null
          status: string
          updated_at?: string
          updated_by?: string | null
          week_start_date: string
        }
        Update: {
          cascaded_from_league_id?: string | null
          club_id?: string
          club_member_id?: string
          created_at?: string
          id?: string
          league_id?: string
          notes?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          week_start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_week_player_status_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_week_player_status_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      league_week_unavailability: {
        Row: {
          club_id: string
          club_member_id: string
          created_at: string
          id: string
          marked_by: string | null
          week_start_date: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          created_at?: string
          id?: string
          marked_by?: string | null
          week_start_date: string
        }
        Update: {
          club_id?: string
          club_member_id?: string
          created_at?: string
          id?: string
          marked_by?: string | null
          week_start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_week_unavailability_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_week_unavailability_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      leagues: {
        Row: {
          affects_ranking_points: boolean
          allow_cross_gender_guests: boolean
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          association_id: string | null
          captain_member_id: string | null
          category: string | null
          club_id: string
          code: string | null
          created_at: string
          created_by_association_id: string | null
          division: string | null
          external_division_id: string | null
          external_team_id: string | null
          fill_up_reminder_enabled: boolean
          id: string
          is_reserve: boolean | null
          ladder_affects: boolean | null
          ladder_update_mode: string
          level: number | null
          level_source: string | null
          logo_url: string | null
          name: string
          nsa_team_code: string | null
          nsa_team_id: string | null
          ranking_weight: number
          reserves_per_team: number
          season_id: string | null
          season_source: string | null
          season_year: number | null
          submitted_to_association_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affects_ranking_points?: boolean
          allow_cross_gender_guests?: boolean
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          association_id?: string | null
          captain_member_id?: string | null
          category?: string | null
          club_id: string
          code?: string | null
          created_at?: string
          created_by_association_id?: string | null
          division?: string | null
          external_division_id?: string | null
          external_team_id?: string | null
          fill_up_reminder_enabled?: boolean
          id?: string
          is_reserve?: boolean | null
          ladder_affects?: boolean | null
          ladder_update_mode?: string
          level?: number | null
          level_source?: string | null
          logo_url?: string | null
          name: string
          nsa_team_code?: string | null
          nsa_team_id?: string | null
          ranking_weight?: number
          reserves_per_team?: number
          season_id?: string | null
          season_source?: string | null
          season_year?: number | null
          submitted_to_association_at?: string | null
          updated_at?: string
        }
        Update: {
          affects_ranking_points?: boolean
          allow_cross_gender_guests?: boolean
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          association_id?: string | null
          captain_member_id?: string | null
          category?: string | null
          club_id?: string
          code?: string | null
          created_at?: string
          created_by_association_id?: string | null
          division?: string | null
          external_division_id?: string | null
          external_team_id?: string | null
          fill_up_reminder_enabled?: boolean
          id?: string
          is_reserve?: boolean | null
          ladder_affects?: boolean | null
          ladder_update_mode?: string
          level?: number | null
          level_source?: string | null
          logo_url?: string | null
          name?: string
          nsa_team_code?: string | null
          nsa_team_id?: string | null
          ranking_weight?: number
          reserves_per_team?: number
          season_id?: string | null
          season_source?: string | null
          season_year?: number | null
          submitted_to_association_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leagues_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "leagues_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leagues_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leagues_created_by_association_id_fkey"
            columns: ["created_by_association_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leagues_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      ledger_audit_log: {
        Row: {
          action: string
          actor_user_id: string | null
          after_json: Json | null
          before_json: Json | null
          club_id: string
          created_at: string
          id: string
          journal_ref: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          after_json?: Json | null
          before_json?: Json | null
          club_id: string
          created_at?: string
          id?: string
          journal_ref: string
          note?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          after_json?: Json | null
          before_json?: Json | null
          club_id?: string
          created_at?: string
          id?: string
          journal_ref?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ledger_audit_log_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      light_fee_sponsorships: {
        Row: {
          allowance_member_id: string | null
          amount: number
          booking_id: string | null
          charge_txn_id: string
          club_id: string
          club_member_id: string
          created_at: string
          duration_minutes: number | null
          id: string
          offset_txn_id: string | null
          reason: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          allowance_member_id?: string | null
          amount: number
          booking_id?: string | null
          charge_txn_id: string
          club_id: string
          club_member_id: string
          created_at?: string
          duration_minutes?: number | null
          id?: string
          offset_txn_id?: string | null
          reason: string
          session_id: string
        }
        Update: {
          allowance_member_id?: string | null
          amount?: number
          booking_id?: string | null
          charge_txn_id?: string
          club_id?: string
          club_member_id?: string
          created_at?: string
          duration_minutes?: number | null
          id?: string
          offset_txn_id?: string | null
          reason?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "light_fee_sponsorships_allowance_member_id_fkey"
            columns: ["allowance_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      light_sessions: {
        Row: {
          booking_id: string
          club_id: string
          court_id: number
          created_at: string
          duration_minutes: number | null
          ended_at: string | null
          fee_charged: number | null
          fee_per_hour: number | null
          id: string
          manual_by_member_id: string | null
          purpose: string
          relay_confirmed_at: string | null
          relay_off_at: string | null
          relay_retry_count: number
          started_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          club_id: string
          court_id: number
          created_at?: string
          duration_minutes?: number | null
          ended_at?: string | null
          fee_charged?: number | null
          fee_per_hour?: number | null
          id?: string
          manual_by_member_id?: string | null
          purpose?: string
          relay_confirmed_at?: string | null
          relay_off_at?: string | null
          relay_retry_count?: number
          started_at?: string
          status?: string
          user_id: string
        }
        Update: {
          booking_id?: string
          club_id?: string
          court_id?: number
          created_at?: string
          duration_minutes?: number | null
          ended_at?: string | null
          fee_charged?: number | null
          fee_per_hour?: number | null
          id?: string
          manual_by_member_id?: string | null
          purpose?: string
          relay_confirmed_at?: string | null
          relay_off_at?: string | null
          relay_retry_count?: number
          started_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "light_sessions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "light_sessions_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "light_sessions_manual_by_member_id_fkey"
            columns: ["manual_by_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      live_marker_sessions: {
        Row: {
          club_id: string | null
          court_number: string | null
          created_at: string
          expires_at: string
          id: string
          marker_user_id: string | null
          pair_code: string
          paired_at: string | null
          state: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          court_number?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          marker_user_id?: string | null
          pair_code: string
          paired_at?: string | null
          state?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          club_id?: string | null
          court_number?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          marker_user_id?: string | null
          pair_code?: string
          paired_at?: string | null
          state?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      maintenance_actions: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          auto_allowed: boolean
          auto_release_qualification: Json | null
          auto_released: boolean
          case_id: string
          commit_sha: string | null
          correlation_tag: string | null
          created_at: string
          deploy_result: Json | null
          execution_class: string
          external_ref: string | null
          id: string
          instruction_text: string
          kind: string
          rejection_reason: string | null
          result_summary: string | null
          risk: string
          rollback: Json | null
          sensitive_areas: string[]
          sent_at: string | null
          sent_hash: string | null
          state: string
          target: string
          tests: NonNullable<Json>
          updated_at: string
          verification: Json | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          auto_allowed?: boolean
          auto_release_qualification?: Json | null
          auto_released?: boolean
          case_id: string
          commit_sha?: string | null
          correlation_tag?: string | null
          created_at?: string
          deploy_result?: Json | null
          execution_class?: string
          external_ref?: string | null
          id?: string
          instruction_text: string
          kind: string
          rejection_reason?: string | null
          result_summary?: string | null
          risk?: string
          rollback?: Json | null
          sensitive_areas?: string[]
          sent_at?: string | null
          sent_hash?: string | null
          state?: string
          target?: string
          tests?: NonNullable<Json>
          updated_at?: string
          verification?: Json | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          auto_allowed?: boolean
          auto_release_qualification?: Json | null
          auto_released?: boolean
          case_id?: string
          commit_sha?: string | null
          correlation_tag?: string | null
          created_at?: string
          deploy_result?: Json | null
          execution_class?: string
          external_ref?: string | null
          id?: string
          instruction_text?: string
          kind?: string
          rejection_reason?: string | null
          result_summary?: string | null
          risk?: string
          rollback?: Json | null
          sensitive_areas?: string[]
          sent_at?: string | null
          sent_hash?: string | null
          state?: string
          target?: string
          tests?: NonNullable<Json>
          updated_at?: string
          verification?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_actions_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "maintenance_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_agent_nonces: {
        Row: {
          nonce: string
          seen_at: string
        }
        ComputedFields: never
        Insert: {
          nonce: string
          seen_at?: string
        }
        Update: {
          nonce?: string
          seen_at?: string
        }
        Relationships: []
      }
      maintenance_agent_settings: {
        Row: {
          auto_release_circuit_open: boolean
          auto_release_circuit_opened_at: string | null
          auto_release_circuit_reason: string | null
          auto_release_enabled: boolean
          auto_release_failure_threshold: number
          dispatch_mode: string
          id: boolean
          lovable_instructions_enabled: boolean
          max_active_cases: number
          max_auto_releases_per_day: number
          max_dispatches_per_day: number
          max_instructions_per_day: number
          pilot_allowlist: string[]
          stage_lock: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          auto_release_circuit_open?: boolean
          auto_release_circuit_opened_at?: string | null
          auto_release_circuit_reason?: string | null
          auto_release_enabled?: boolean
          auto_release_failure_threshold?: number
          dispatch_mode?: string
          id?: boolean
          lovable_instructions_enabled?: boolean
          max_active_cases?: number
          max_auto_releases_per_day?: number
          max_dispatches_per_day?: number
          max_instructions_per_day?: number
          pilot_allowlist?: string[]
          stage_lock?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          auto_release_circuit_open?: boolean
          auto_release_circuit_opened_at?: string | null
          auto_release_circuit_reason?: string | null
          auto_release_enabled?: boolean
          auto_release_failure_threshold?: number
          dispatch_mode?: string
          id?: boolean
          lovable_instructions_enabled?: boolean
          max_active_cases?: number
          max_auto_releases_per_day?: number
          max_dispatches_per_day?: number
          max_instructions_per_day?: number
          pilot_allowlist?: string[]
          stage_lock?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      maintenance_analyses: {
        Row: {
          actor_label: string | null
          actor_type: string
          affected_module: string | null
          case_id: string
          classification: string | null
          code_change_needed: boolean | null
          created_at: string
          db_change_needed: boolean | null
          id: string
          info_request: string | null
          more_info_needed: boolean
          probable_cause: string | null
          proposed_action: string | null
          risk: string | null
          summary: string
        }
        ComputedFields: never
        Insert: {
          actor_label?: string | null
          actor_type?: string
          affected_module?: string | null
          case_id: string
          classification?: string | null
          code_change_needed?: boolean | null
          created_at?: string
          db_change_needed?: boolean | null
          id?: string
          info_request?: string | null
          more_info_needed?: boolean
          probable_cause?: string | null
          proposed_action?: string | null
          risk?: string | null
          summary: string
        }
        Update: {
          actor_label?: string | null
          actor_type?: string
          affected_module?: string | null
          case_id?: string
          classification?: string | null
          code_change_needed?: boolean | null
          created_at?: string
          db_change_needed?: boolean | null
          id?: string
          info_request?: string | null
          more_info_needed?: boolean
          probable_cause?: string | null
          proposed_action?: string | null
          risk?: string | null
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_analyses_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "maintenance_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_case_requesters: {
        Row: {
          case_id: string
          created_at: string
          id: string
          interaction_id: string | null
          notified_at: string | null
          scope_snapshot: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          case_id: string
          created_at?: string
          id?: string
          interaction_id?: string | null
          notified_at?: string | null
          scope_snapshot?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          case_id?: string
          created_at?: string
          id?: string
          interaction_id?: string | null
          notified_at?: string | null
          scope_snapshot?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_case_requesters_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "maintenance_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_case_requesters_interaction_id_fkey"
            columns: ["interaction_id"]
            isOneToOne: false
            referencedRelation: "ai_assist_interactions"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_cases: {
        Row: {
          agent_stage: string | null
          auto_fixed: boolean
          bug_report_id: string | null
          closed_at: string | null
          club_id: string | null
          created_at: string
          current_analysis_id: string | null
          id: string
          kind: string
          last_actor_type: string
          org_id: string | null
          released_at: string | null
          requires_approval: boolean
          resolution_path: string | null
          risk: string
          sensitive_areas: string[]
          status: string
          technical_result: NonNullable<Json>
          ticket_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_stage?: string | null
          auto_fixed?: boolean
          bug_report_id?: string | null
          closed_at?: string | null
          club_id?: string | null
          created_at?: string
          current_analysis_id?: string | null
          id?: string
          kind: string
          last_actor_type?: string
          org_id?: string | null
          released_at?: string | null
          requires_approval?: boolean
          resolution_path?: string | null
          risk?: string
          sensitive_areas?: string[]
          status?: string
          technical_result?: NonNullable<Json>
          ticket_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          agent_stage?: string | null
          auto_fixed?: boolean
          bug_report_id?: string | null
          closed_at?: string | null
          club_id?: string | null
          created_at?: string
          current_analysis_id?: string | null
          id?: string
          kind?: string
          last_actor_type?: string
          org_id?: string | null
          released_at?: string | null
          requires_approval?: boolean
          resolution_path?: string | null
          risk?: string
          sensitive_areas?: string[]
          status?: string
          technical_result?: NonNullable<Json>
          ticket_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_cases_bug_report_id_fkey"
            columns: ["bug_report_id"]
            isOneToOne: true
            referencedRelation: "ai_bug_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_cases_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_cases_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_cases_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: true
            referencedRelation: "support_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_dispatches: {
        Row: {
          attempt: number
          case_id: string
          claimed_by: string | null
          created_at: string
          id: string
          idempotency_key: string
          last_error: string | null
          lease_expires_at: string | null
          next_attempt_at: string
          packet: Json | null
          packet_hash: string | null
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt?: number
          case_id: string
          claimed_by?: string | null
          created_at?: string
          id?: string
          idempotency_key: string
          last_error?: string | null
          lease_expires_at?: string | null
          next_attempt_at?: string
          packet?: Json | null
          packet_hash?: string | null
          state?: string
          updated_at?: string
        }
        Update: {
          attempt?: number
          case_id?: string
          claimed_by?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string
          last_error?: string | null
          lease_expires_at?: string | null
          next_attempt_at?: string
          packet?: Json | null
          packet_hash?: string | null
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_dispatches_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "maintenance_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_events: {
        Row: {
          action_id: string | null
          actor_label: string | null
          actor_type: string
          case_id: string
          created_at: string
          from_status: string | null
          id: string
          note: string | null
          to_status: string | null
        }
        ComputedFields: never
        Insert: {
          action_id?: string | null
          actor_label?: string | null
          actor_type: string
          case_id: string
          created_at?: string
          from_status?: string | null
          id?: string
          note?: string | null
          to_status?: string | null
        }
        Update: {
          action_id?: string | null
          actor_label?: string | null
          actor_type?: string
          case_id?: string
          created_at?: string
          from_status?: string | null
          id?: string
          note?: string | null
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_events_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "maintenance_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      mandate_arrears_plans: {
        Row: {
          amount_collected: number
          club_id: string
          club_member_id: string
          covered_fee_ids: string[]
          created_at: string
          created_by: string | null
          credit_applied: number
          ends_on: string
          fee_plan_excluded: number
          id: string
          mandate_id: string
          monthly_extra: number
          months_charged: number
          months_total: number
          starts_on: string
          status: string
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_collected?: number
          club_id: string
          club_member_id: string
          covered_fee_ids?: string[]
          created_at?: string
          created_by?: string | null
          credit_applied?: number
          ends_on: string
          fee_plan_excluded?: number
          id?: string
          mandate_id: string
          monthly_extra: number
          months_charged?: number
          months_total: number
          starts_on?: string
          status?: string
          total_amount: number
          updated_at?: string
        }
        Update: {
          amount_collected?: number
          club_id?: string
          club_member_id?: string
          covered_fee_ids?: string[]
          created_at?: string
          created_by?: string | null
          credit_applied?: number
          ends_on?: string
          fee_plan_excluded?: number
          id?: string
          mandate_id?: string
          monthly_extra?: number
          months_charged?: number
          months_total?: number
          starts_on?: string
          status?: string
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mandate_arrears_plans_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mandate_arrears_plans_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mandate_arrears_plans_mandate_id_fkey"
            columns: ["mandate_id"]
            isOneToOne: false
            referencedRelation: "stitch_mandates"
            referencedColumns: ["id"]
          },
        ]
      }
      mandate_lifecycle_notifications: {
        Row: {
          club_id: string
          created_at: string
          event: string
          id: string
          mandate_id: string
          mandate_status: string
          recipient_count: number
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          event: string
          id?: string
          mandate_id: string
          mandate_status: string
          recipient_count?: number
        }
        Update: {
          club_id?: string
          created_at?: string
          event?: string
          id?: string
          mandate_id?: string
          mandate_status?: string
          recipient_count?: number
        }
        Relationships: []
      }
      match_correction_requests: {
        Row: {
          created_at: string
          id: string
          match_id: string
          proposed_game_scores: string | null
          proposed_score: string | null
          proposed_winner_member_id: string | null
          reason: string
          requested_by: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          proposed_game_scores?: string | null
          proposed_score?: string | null
          proposed_winner_member_id?: string | null
          reason: string
          requested_by?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          tournament_id: string
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          proposed_game_scores?: string | null
          proposed_score?: string | null
          proposed_winner_member_id?: string | null
          reason?: string
          requested_by?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_correction_requests_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_correction_requests_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_correction_requests_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      match_day_access: {
        Row: {
          club_id: string
          competition_id: string
          competition_kind: string
          created_at: string
          created_by: string | null
          id: string
          regenerated_from: string | null
          revoked_at: string | null
          status: string
          token: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          competition_id: string
          competition_kind: string
          created_at?: string
          created_by?: string | null
          id?: string
          regenerated_from?: string | null
          revoked_at?: string | null
          status?: string
          token: string
          token_hash: string
        }
        Update: {
          club_id?: string
          competition_id?: string
          competition_kind?: string
          created_at?: string
          created_by?: string | null
          id?: string
          regenerated_from?: string | null
          revoked_at?: string | null
          status?: string
          token?: string
          token_hash?: string
        }
        Relationships: []
      }
      match_disputes: {
        Row: {
          created_at: string
          id: string
          match_id: string
          raised_by: string
          reason: string
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          raised_by: string
          reason?: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          raised_by?: string
          reason?: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_disputes_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          challenge_id: string | null
          club_id: string | null
          confirmed: boolean
          court_id: number | null
          created_at: string
          disputed: boolean
          duration_s: number | null
          event_label: string | null
          external_opponent_name: string | null
          game_scores: string | null
          id: string
          is_imported: boolean
          ladder_effects_applied_at: string | null
          match_date: string
          notes: string | null
          player_a: string | null
          player_a_member_id: string | null
          player_b: string | null
          player_b_member_id: string | null
          score: string | null
          season_year: number | null
          source_type: string | null
          submitted_by: string | null
          submitted_by_member_id: string | null
          winner_id: string | null
          winner_member_id: string | null
        }
        ComputedFields: never
        Insert: {
          challenge_id?: string | null
          club_id?: string | null
          confirmed?: boolean
          court_id?: number | null
          created_at?: string
          disputed?: boolean
          duration_s?: number | null
          event_label?: string | null
          external_opponent_name?: string | null
          game_scores?: string | null
          id?: string
          is_imported?: boolean
          ladder_effects_applied_at?: string | null
          match_date?: string
          notes?: string | null
          player_a?: string | null
          player_a_member_id?: string | null
          player_b?: string | null
          player_b_member_id?: string | null
          score?: string | null
          season_year?: number | null
          source_type?: string | null
          submitted_by?: string | null
          submitted_by_member_id?: string | null
          winner_id?: string | null
          winner_member_id?: string | null
        }
        Update: {
          challenge_id?: string | null
          club_id?: string | null
          confirmed?: boolean
          court_id?: number | null
          created_at?: string
          disputed?: boolean
          duration_s?: number | null
          event_label?: string | null
          external_opponent_name?: string | null
          game_scores?: string | null
          id?: string
          is_imported?: boolean
          ladder_effects_applied_at?: string | null
          match_date?: string
          notes?: string | null
          player_a?: string | null
          player_a_member_id?: string | null
          player_b?: string | null
          player_b_member_id?: string | null
          score?: string | null
          season_year?: number | null
          source_type?: string | null
          submitted_by?: string | null
          submitted_by_member_id?: string | null
          winner_id?: string | null
          winner_member_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matches_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_player_a_member_id_fkey"
            columns: ["player_a_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_player_b_member_id_fkey"
            columns: ["player_b_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_submitted_by_member_id_fkey"
            columns: ["submitted_by_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_winner_member_id_fkey"
            columns: ["winner_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_account_delegations: {
        Row: {
          club_id: string
          created_at: string
          delegate_member_id: string
          family_group_id: string | null
          grantor_member_id: string
          id: string
          requested_at: string
          requested_by_user_id: string | null
          responded_at: string | null
          revoked_at: string | null
          revoked_by_user_id: string | null
          scope: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          delegate_member_id: string
          family_group_id?: string | null
          grantor_member_id: string
          id?: string
          requested_at?: string
          requested_by_user_id?: string | null
          responded_at?: string | null
          revoked_at?: string | null
          revoked_by_user_id?: string | null
          scope?: string
          status?: string
          updated_at?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          delegate_member_id?: string
          family_group_id?: string | null
          grantor_member_id?: string
          id?: string
          requested_at?: string
          requested_by_user_id?: string | null
          responded_at?: string | null
          revoked_at?: string | null
          revoked_by_user_id?: string | null
          scope?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_account_delegations_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_account_delegations_delegate_member_id_fkey"
            columns: ["delegate_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_account_delegations_family_group_id_fkey"
            columns: ["family_group_id"]
            isOneToOne: false
            referencedRelation: "club_family_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_account_delegations_grantor_member_id_fkey"
            columns: ["grantor_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_activation_invites: {
        Row: {
          campaign_id: string | null
          club_id: string
          club_member_id: string
          created_at: string
          expires_at: string
          id: string
          issued_by: string | null
          revoked_at: string | null
          token_hash: string
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          club_id: string
          club_member_id: string
          created_at?: string
          expires_at: string
          id?: string
          issued_by?: string | null
          revoked_at?: string | null
          token_hash: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          campaign_id?: string | null
          club_id?: string
          club_member_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          issued_by?: string | null
          revoked_at?: string | null
          token_hash?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_activation_invites_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_activation_invites_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_association_affiliations: {
        Row: {
          active: boolean
          association_id: string
          club_member_id: string
          created_at: string
          deactivated_at: string | null
          id: string
          joined_at: string
          league_association_number: string | null
          registration_checked_at: string | null
          registration_source: string | null
          registration_status: string
          registration_valid_until: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          association_id: string
          club_member_id: string
          created_at?: string
          deactivated_at?: string | null
          id?: string
          joined_at?: string
          league_association_number?: string | null
          registration_checked_at?: string | null
          registration_source?: string | null
          registration_status?: string
          registration_valid_until?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          association_id?: string
          club_member_id?: string
          created_at?: string
          deactivated_at?: string | null
          id?: string
          joined_at?: string
          league_association_number?: string | null
          registration_checked_at?: string | null
          registration_source?: string | null
          registration_status?: string
          registration_valid_until?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_association_affiliations_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "member_association_affiliations_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_association_affiliations_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_bar_otps: {
        Row: {
          attempts: number
          club_id: string
          club_member_id: string
          code_hash: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          purpose: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          club_id: string
          club_member_id: string
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          purpose?: string
        }
        Update: {
          attempts?: number
          club_id?: string
          club_member_id?: string
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          purpose?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_bar_otps_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_bar_otps_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_bar_pins: {
        Row: {
          club_id: string
          club_member_id: string
          created_at: string
          failed_attempts: number
          locked_until: string | null
          pin_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          created_at?: string
          failed_attempts?: number
          locked_until?: string | null
          pin_hash: string
          updated_at?: string
        }
        Update: {
          club_id?: string
          club_member_id?: string
          created_at?: string
          failed_attempts?: number
          locked_until?: string | null
          pin_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_bar_pins_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_bar_pins_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: true
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_capability_overrides: {
        Row: {
          can_delegate: boolean
          capability_key: string
          club_id: string
          club_member_id: string
          created_at: string
          delegated_from: string | null
          effect: string
          granted_by: string | null
          id: string
          reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          can_delegate?: boolean
          capability_key: string
          club_id: string
          club_member_id: string
          created_at?: string
          delegated_from?: string | null
          effect: string
          granted_by?: string | null
          id?: string
          reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          source?: string
        }
        Update: {
          can_delegate?: boolean
          capability_key?: string
          club_id?: string
          club_member_id?: string
          created_at?: string
          delegated_from?: string | null
          effect?: string
          granted_by?: string | null
          id?: string
          reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_capability_overrides_capability_key_fkey"
            columns: ["capability_key"]
            isOneToOne: false
            referencedRelation: "capability_catalogue"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "member_capability_overrides_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_capability_overrides_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_capability_overrides_delegated_from_fkey"
            columns: ["delegated_from"]
            isOneToOne: false
            referencedRelation: "member_capability_overrides"
            referencedColumns: ["id"]
          },
        ]
      }
      member_credit_allowance_overrides: {
        Row: {
          amount: number
          club_id: string
          club_member_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          club_id: string
          club_member_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          club_id?: string
          club_member_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_credit_allowance_overrides_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_credit_allowance_overrides_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: true
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_credit_transactions: {
        Row: {
          amount: number
          club_id: string
          club_member_id: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          description: string | null
          fee_payment_id: string | null
          id: string
          method: string | null
          proof_url: string | null
          reference: string | null
          status: string
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          club_id: string
          club_member_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          description?: string | null
          fee_payment_id?: string | null
          id?: string
          method?: string | null
          proof_url?: string | null
          reference?: string | null
          status?: string
          type?: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          club_id?: string
          club_member_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          description?: string | null
          fee_payment_id?: string | null
          id?: string
          method?: string | null
          proof_url?: string | null
          reference?: string | null
          status?: string
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_credit_transactions_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_credit_transactions_fee_payment_id_fkey"
            columns: ["fee_payment_id"]
            isOneToOne: false
            referencedRelation: "club_member_fee_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      member_credit_transfers: {
        Row: {
          amount: number
          club_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          expires_at: string
          from_member_id: string
          id: string
          journal_ref: string | null
          note: string | null
          requested_as: string
          requested_by: string
          status: string
          to_member_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          club_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at?: string
          from_member_id: string
          id?: string
          journal_ref?: string | null
          note?: string | null
          requested_as?: string
          requested_by: string
          status?: string
          to_member_id: string
        }
        Update: {
          amount?: number
          club_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at?: string
          from_member_id?: string
          id?: string
          journal_ref?: string | null
          note?: string | null
          requested_as?: string
          requested_by?: string
          status?: string
          to_member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_credit_transfers_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_credit_transfers_from_member_id_fkey"
            columns: ["from_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_credit_transfers_to_member_id_fkey"
            columns: ["to_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_fee_categories: {
        Row: {
          active: boolean
          age_move_to_category_id: string | null
          annual_fee: number
          billing_period: string
          club_id: string
          created_at: string
          debit_order_eligible: boolean
          debit_order_rail: string
          description: string | null
          due_day: number
          due_month: number
          family_additional_category_id: string | null
          family_allowed_relationships: string[]
          family_child_category_id: string | null
          family_dependent_max_age: number | null
          family_max_additional: number | null
          family_next_child_category_id: string | null
          family_other_category_id: string | null
          family_role: string | null
          family_spouse_category_id: string | null
          fee_class: string
          free_court_lights: boolean
          id: string
          is_non_playing: boolean
          monthly_fee: number | null
          name: string
          payment_due_day: number | null
          payment_due_month: number | null
          pro_rate: boolean
          qualifying_min_age: number | null
          qualifying_under_age: number | null
          rate_season_year: number | null
          recurring_debit_day: number | null
          recurring_enabled: boolean
          recurring_rails: string[]
          show_on_landing: boolean
          sort_order: number
          updated_at: string
          visitor_pass_kind: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          age_move_to_category_id?: string | null
          annual_fee?: number
          billing_period?: string
          club_id: string
          created_at?: string
          debit_order_eligible?: boolean
          debit_order_rail?: string
          description?: string | null
          due_day?: number
          due_month?: number
          family_additional_category_id?: string | null
          family_allowed_relationships?: string[]
          family_child_category_id?: string | null
          family_dependent_max_age?: number | null
          family_max_additional?: number | null
          family_next_child_category_id?: string | null
          family_other_category_id?: string | null
          family_role?: string | null
          family_spouse_category_id?: string | null
          fee_class?: string
          free_court_lights?: boolean
          id?: string
          is_non_playing?: boolean
          monthly_fee?: number | null
          name: string
          payment_due_day?: number | null
          payment_due_month?: number | null
          pro_rate?: boolean
          qualifying_min_age?: number | null
          qualifying_under_age?: number | null
          rate_season_year?: number | null
          recurring_debit_day?: number | null
          recurring_enabled?: boolean
          recurring_rails?: string[]
          show_on_landing?: boolean
          sort_order?: number
          updated_at?: string
          visitor_pass_kind?: string | null
        }
        Update: {
          active?: boolean
          age_move_to_category_id?: string | null
          annual_fee?: number
          billing_period?: string
          club_id?: string
          created_at?: string
          debit_order_eligible?: boolean
          debit_order_rail?: string
          description?: string | null
          due_day?: number
          due_month?: number
          family_additional_category_id?: string | null
          family_allowed_relationships?: string[]
          family_child_category_id?: string | null
          family_dependent_max_age?: number | null
          family_max_additional?: number | null
          family_next_child_category_id?: string | null
          family_other_category_id?: string | null
          family_role?: string | null
          family_spouse_category_id?: string | null
          fee_class?: string
          free_court_lights?: boolean
          id?: string
          is_non_playing?: boolean
          monthly_fee?: number | null
          name?: string
          payment_due_day?: number | null
          payment_due_month?: number | null
          pro_rate?: boolean
          qualifying_min_age?: number | null
          qualifying_under_age?: number | null
          rate_season_year?: number | null
          recurring_debit_day?: number | null
          recurring_enabled?: boolean
          recurring_rails?: string[]
          show_on_landing?: boolean
          sort_order?: number
          updated_at?: string
          visitor_pass_kind?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_fee_categories_age_move_to_category_id_fkey"
            columns: ["age_move_to_category_id"]
            isOneToOne: false
            referencedRelation: "member_fee_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_fee_categories_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_fee_categories_family_additional_category_id_fkey"
            columns: ["family_additional_category_id"]
            isOneToOne: false
            referencedRelation: "member_fee_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_fee_categories_family_child_category_id_fkey"
            columns: ["family_child_category_id"]
            isOneToOne: false
            referencedRelation: "member_fee_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_fee_categories_family_next_child_category_id_fkey"
            columns: ["family_next_child_category_id"]
            isOneToOne: false
            referencedRelation: "member_fee_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_fee_categories_family_other_category_id_fkey"
            columns: ["family_other_category_id"]
            isOneToOne: false
            referencedRelation: "member_fee_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_fee_categories_family_spouse_category_id_fkey"
            columns: ["family_spouse_category_id"]
            isOneToOne: false
            referencedRelation: "member_fee_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      member_gobook_credentials: {
        Row: {
          club_member_id: string
          court_manager_membership_number: string | null
          created_at: string
          gobook_password_ciphertext: string
          gobook_password_iv: string
          gobook_pin: string | null
          gobook_username: string
          id: string
          is_sync_source: boolean
          last_verification_status: string | null
          last_verified_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_member_id: string
          court_manager_membership_number?: string | null
          created_at?: string
          gobook_password_ciphertext: string
          gobook_password_iv: string
          gobook_pin?: string | null
          gobook_username: string
          id?: string
          is_sync_source?: boolean
          last_verification_status?: string | null
          last_verified_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          club_member_id?: string
          court_manager_membership_number?: string | null
          created_at?: string
          gobook_password_ciphertext?: string
          gobook_password_iv?: string
          gobook_pin?: string | null
          gobook_username?: string
          id?: string
          is_sync_source?: boolean
          last_verification_status?: string | null
          last_verified_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_gobook_credentials_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: true
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_import_staging: {
        Row: {
          address: string | null
          batch: string
          club_id: string
          created_at: string
          credit_amount: number | null
          date_of_birth: string | null
          email: string | null
          fee_amount: number | null
          fee_code: string | null
          first_name: string | null
          gender: string | null
          id: string
          last_name: string | null
          matched_member_id: string | null
          occupation: string | null
          phone: string | null
          renewal_date: string | null
          src_member_no: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          batch: string
          club_id: string
          created_at?: string
          credit_amount?: number | null
          date_of_birth?: string | null
          email?: string | null
          fee_amount?: number | null
          fee_code?: string | null
          first_name?: string | null
          gender?: string | null
          id?: string
          last_name?: string | null
          matched_member_id?: string | null
          occupation?: string | null
          phone?: string | null
          renewal_date?: string | null
          src_member_no?: string | null
        }
        Update: {
          address?: string | null
          batch?: string
          club_id?: string
          created_at?: string
          credit_amount?: number | null
          date_of_birth?: string | null
          email?: string | null
          fee_amount?: number | null
          fee_code?: string | null
          first_name?: string | null
          gender?: string | null
          id?: string
          last_name?: string | null
          matched_member_id?: string | null
          occupation?: string | null
          phone?: string | null
          renewal_date?: string | null
          src_member_no?: string | null
        }
        Relationships: []
      }
      member_league_registrations: {
        Row: {
          club_member_id: string
          created_at: string
          id: string
          is_captain: boolean
          is_reserve: boolean
          league_association_number: string | null
          league_id: string | null
          player_rank: number | null
          reserve_order: number | null
          shadow_division: number | null
          shadow_player_rank: number | null
          ssa_number: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_member_id: string
          created_at?: string
          id?: string
          is_captain?: boolean
          is_reserve?: boolean
          league_association_number?: string | null
          league_id?: string | null
          player_rank?: number | null
          reserve_order?: number | null
          shadow_division?: number | null
          shadow_player_rank?: number | null
          ssa_number?: string | null
          updated_at?: string
        }
        Update: {
          club_member_id?: string
          created_at?: string
          id?: string
          is_captain?: boolean
          is_reserve?: boolean
          league_association_number?: string | null
          league_id?: string | null
          player_rank?: number | null
          reserve_order?: number | null
          shadow_division?: number | null
          shadow_player_rank?: number | null
          ssa_number?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_league_registrations_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_league_registrations_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
        ]
      }
      member_league_registrations_audit: {
        Row: {
          action: string
          actor_user_id: string | null
          changed_at: string
          club_id: string | null
          club_member_id: string | null
          id: string
          league_id: string | null
          new_is_captain: boolean | null
          new_is_reserve: boolean | null
          new_league_association_number: string | null
          new_player_rank: number | null
          old_is_captain: boolean | null
          old_is_reserve: boolean | null
          old_league_association_number: string | null
          old_player_rank: number | null
          registration_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          changed_at?: string
          club_id?: string | null
          club_member_id?: string | null
          id?: string
          league_id?: string | null
          new_is_captain?: boolean | null
          new_is_reserve?: boolean | null
          new_league_association_number?: string | null
          new_player_rank?: number | null
          old_is_captain?: boolean | null
          old_is_reserve?: boolean | null
          old_league_association_number?: string | null
          old_player_rank?: number | null
          registration_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          changed_at?: string
          club_id?: string | null
          club_member_id?: string | null
          id?: string
          league_id?: string | null
          new_is_captain?: boolean | null
          new_is_reserve?: boolean | null
          new_league_association_number?: string | null
          new_player_rank?: number | null
          old_is_captain?: boolean | null
          old_is_reserve?: boolean | null
          old_league_association_number?: string | null
          old_player_rank?: number | null
          registration_id?: string | null
        }
        Relationships: []
      }
      member_nsa_credentials: {
        Row: {
          club_member_id: string
          created_at: string
          id: string
          last_verification_status: string | null
          last_verified_at: string | null
          nsa_password_ciphertext: string
          nsa_password_iv: string
          nsa_username: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_member_id: string
          created_at?: string
          id?: string
          last_verification_status?: string | null
          last_verified_at?: string | null
          nsa_password_ciphertext: string
          nsa_password_iv: string
          nsa_username: string
          updated_at?: string
          user_id: string
        }
        Update: {
          club_member_id?: string
          created_at?: string
          id?: string
          last_verification_status?: string | null
          last_verified_at?: string | null
          nsa_password_ciphertext?: string
          nsa_password_iv?: string
          nsa_username?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_nsa_credentials_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: true
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_role_assignments: {
        Row: {
          club_id: string
          club_member_id: string
          created_at: string
          delegated_from: string | null
          granted_by: string | null
          id: string
          reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          role_name: string
          source: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          created_at?: string
          delegated_from?: string | null
          granted_by?: string | null
          id?: string
          reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role_name: string
          source?: string
        }
        Update: {
          club_id?: string
          club_member_id?: string
          created_at?: string
          delegated_from?: string | null
          granted_by?: string | null
          id?: string
          reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role_name?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_role_assignments_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_role_assignments_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_role_assignments_delegated_from_fkey"
            columns: ["delegated_from"]
            isOneToOne: false
            referencedRelation: "member_role_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      member_signatures: {
        Row: {
          club_id: string
          club_member_id: string
          path: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          club_member_id: string
          path: string
          updated_at?: string
          user_id: string
        }
        Update: {
          club_id?: string
          club_member_id?: string
          path?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_signatures_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_signatures_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: true
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_stats_cache: {
        Row: {
          category: string
          computed_at: string | null
          lost: number
          member_id: string
          played: number
          season_year: number
          updated_at: string
          won: number
        }
        ComputedFields: never
        Insert: {
          category: string
          computed_at?: string | null
          lost?: number
          member_id: string
          played?: number
          season_year: number
          updated_at?: string
          won?: number
        }
        Update: {
          category?: string
          computed_at?: string | null
          lost?: number
          member_id?: string
          played?: number
          season_year?: number
          updated_at?: string
          won?: number
        }
        Relationships: []
      }
      member_suspension_log: {
        Row: {
          automatic: boolean
          changed_by: string | null
          club_id: string
          club_member_id: string
          created_at: string
          id: string
          new_status: Database["public"]["Enums"]["member_suspension_status"]
          outstanding: number | null
          previous_status:
            | Database["public"]["Enums"]["member_suspension_status"]
            | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          automatic?: boolean
          changed_by?: string | null
          club_id: string
          club_member_id: string
          created_at?: string
          id?: string
          new_status: Database["public"]["Enums"]["member_suspension_status"]
          outstanding?: number | null
          previous_status?:
            | Database["public"]["Enums"]["member_suspension_status"]
            | null
          reason?: string | null
        }
        Update: {
          automatic?: boolean
          changed_by?: string | null
          club_id?: string
          club_member_id?: string
          created_at?: string
          id?: string
          new_status?: Database["public"]["Enums"]["member_suspension_status"]
          outstanding?: number | null
          previous_status?:
            | Database["public"]["Enums"]["member_suspension_status"]
            | null
          reason?: string | null
        }
        Relationships: []
      }
      mobile_platform_admin_inspection_audit: {
        Row: {
          action: string
          admin_user_id: string
          club_id: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_user_id: string
          club_id: string
          created_at?: string
          id?: string
        }
        Update: {
          action?: string
          admin_user_id?: string
          club_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobile_platform_admin_inspection_audit_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      national_body_fee_schedule: {
        Row: {
          active: boolean
          amount: number
          basis: string
          created_at: string
          due_day: number | null
          due_month: number | null
          id: string
          label: string
          notes: string | null
          organisation_id: string
          season_year: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount: number
          basis: string
          created_at?: string
          due_day?: number | null
          due_month?: number | null
          id?: string
          label: string
          notes?: string | null
          organisation_id: string
          season_year: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount?: number
          basis?: string
          created_at?: string
          due_day?: number | null
          due_month?: number | null
          id?: string
          label?: string
          notes?: string | null
          organisation_id?: string
          season_year?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "national_body_fee_schedule_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      national_body_fees: {
        Row: {
          abbreviation: string | null
          active: boolean
          billing_period: string
          body_name: string
          club_id: string
          created_at: string
          debit_order_eligible: boolean
          debit_order_rail: string
          due_day: number
          fee_annual: number | null
          fee_class: string
          fee_due_month: number | null
          fee_payable_to: string | null
          fee_payment_details: string | null
          fee_type: string
          id: string
          pro_rate: boolean
          rate_season_year: number | null
          show_on_landing: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          abbreviation?: string | null
          active?: boolean
          billing_period?: string
          body_name?: string
          club_id: string
          created_at?: string
          debit_order_eligible?: boolean
          debit_order_rail?: string
          due_day?: number
          fee_annual?: number | null
          fee_class?: string
          fee_due_month?: number | null
          fee_payable_to?: string | null
          fee_payment_details?: string | null
          fee_type?: string
          id?: string
          pro_rate?: boolean
          rate_season_year?: number | null
          show_on_landing?: boolean
          updated_at?: string
        }
        Update: {
          abbreviation?: string | null
          active?: boolean
          billing_period?: string
          body_name?: string
          club_id?: string
          created_at?: string
          debit_order_eligible?: boolean
          debit_order_rail?: string
          due_day?: number
          fee_annual?: number | null
          fee_class?: string
          fee_due_month?: number | null
          fee_payable_to?: string | null
          fee_payment_details?: string | null
          fee_type?: string
          id?: string
          pro_rate?: boolean
          rate_season_year?: number | null
          show_on_landing?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "national_body_fees_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      national_licence_products: {
        Row: {
          active: boolean
          amount: number
          billing_enabled: boolean
          code: string
          created_at: string
          id: string
          name: string
          org_id: string
          season_year: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount?: number
          billing_enabled?: boolean
          code: string
          created_at?: string
          id?: string
          name: string
          org_id: string
          season_year: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount?: number
          billing_enabled?: boolean
          code?: string
          created_at?: string
          id?: string
          name?: string
          org_id?: string
          season_year?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "national_licence_products_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          club_member_id: string | null
          created_at: string
          data: Json | null
          id: string
          message: string
          read: boolean
          title: string
          type: string
          url: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          club_member_id?: string | null
          created_at?: string
          data?: Json | null
          id?: string
          message: string
          read?: boolean
          title: string
          type?: string
          url?: string | null
          user_id?: string | null
        }
        Update: {
          club_member_id?: string | null
          created_at?: string
          data?: Json | null
          id?: string
          message?: string
          read?: boolean
          title?: string
          type?: string
          url?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      nsa_rubber_history: {
        Row: {
          category: string | null
          created_at: string
          fixture_date: string
          games_against: number | null
          games_for: number | null
          id: string
          is_home: boolean
          league_label: string | null
          nsa_fixture_id: number
          nsa_league_id: number | null
          opponent_code: string | null
          opponent_name: string | null
          player_code: string
          player_name: string | null
          points_against: number | null
          points_for: number | null
          position: number
          round: number | null
          rubbers_against: number | null
          rubbers_for: number | null
          scraped_at: string
          season_code: string | null
          season_year: number | null
          team_code: string
          won: boolean | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          fixture_date: string
          games_against?: number | null
          games_for?: number | null
          id?: string
          is_home: boolean
          league_label?: string | null
          nsa_fixture_id: number
          nsa_league_id?: number | null
          opponent_code?: string | null
          opponent_name?: string | null
          player_code: string
          player_name?: string | null
          points_against?: number | null
          points_for?: number | null
          position: number
          round?: number | null
          rubbers_against?: number | null
          rubbers_for?: number | null
          scraped_at?: string
          season_code?: string | null
          season_year?: number | null
          team_code: string
          won?: boolean | null
        }
        Update: {
          category?: string | null
          created_at?: string
          fixture_date?: string
          games_against?: number | null
          games_for?: number | null
          id?: string
          is_home?: boolean
          league_label?: string | null
          nsa_fixture_id?: number
          nsa_league_id?: number | null
          opponent_code?: string | null
          opponent_name?: string | null
          player_code?: string
          player_name?: string | null
          points_against?: number | null
          points_for?: number | null
          position?: number
          round?: number | null
          rubbers_against?: number | null
          rubbers_for?: number | null
          scraped_at?: string
          season_code?: string | null
          season_year?: number | null
          team_code?: string
          won?: boolean | null
        }
        Relationships: []
      }
      nsa_sync_issues: {
        Row: {
          created_at: string
          external_ref: string | null
          id: string
          issue_type: string
          label: string | null
          payload: NonNullable<Json>
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          run_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          external_ref?: string | null
          id?: string
          issue_type: string
          label?: string | null
          payload?: NonNullable<Json>
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          run_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          external_ref?: string | null
          id?: string
          issue_type?: string
          label?: string | null
          payload?: NonNullable<Json>
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          run_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "nsa_sync_issues_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "nsa_sync_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      nsa_sync_runs: {
        Row: {
          association_id: string | null
          created_at: string
          created_count: number
          details: NonNullable<Json>
          error_count: number
          finished_at: string | null
          id: string
          kind: string
          season_code: string | null
          season_year: number | null
          seen_count: number
          skipped_count: number
          started_at: string
          status: string
          triggered_by: string | null
          updated_at: string
          updated_count: number
        }
        ComputedFields: never
        Insert: {
          association_id?: string | null
          created_at?: string
          created_count?: number
          details?: NonNullable<Json>
          error_count?: number
          finished_at?: string | null
          id?: string
          kind: string
          season_code?: string | null
          season_year?: number | null
          seen_count?: number
          skipped_count?: number
          started_at?: string
          status?: string
          triggered_by?: string | null
          updated_at?: string
          updated_count?: number
        }
        Update: {
          association_id?: string | null
          created_at?: string
          created_count?: number
          details?: NonNullable<Json>
          error_count?: number
          finished_at?: string | null
          id?: string
          kind?: string
          season_code?: string | null
          season_year?: number | null
          seen_count?: number
          skipped_count?: number
          started_at?: string
          status?: string
          triggered_by?: string | null
          updated_at?: string
          updated_count?: number
        }
        Relationships: []
      }
      office_role_defaults: {
        Row: {
          office: string
          role_name: string
        }
        ComputedFields: never
        Insert: {
          office: string
          role_name: string
        }
        Update: {
          office?: string
          role_name?: string
        }
        Relationships: []
      }
      opponent_contact_access_log: {
        Row: {
          at: string
          channel: string
          fixture_id: string
          fixture_kind: string
          id: string
          opponent_member_id: string | null
          revealed: boolean
          viewer: string | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          channel?: string
          fixture_id: string
          fixture_kind: string
          id?: string
          opponent_member_id?: string | null
          revealed: boolean
          viewer?: string | null
        }
        Update: {
          at?: string
          channel?: string
          fixture_id?: string
          fixture_kind?: string
          id?: string
          opponent_member_id?: string | null
          revealed?: boolean
          viewer?: string | null
        }
        Relationships: []
      }
      org_groupings: {
        Row: {
          child_org_id: string
          created_at: string
          created_by: string | null
          id: string
          mode: string
          parent_org_id: string
        }
        ComputedFields: never
        Insert: {
          child_org_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          mode?: string
          parent_org_id: string
        }
        Update: {
          child_org_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          mode?: string
          parent_org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_groupings_child_org_id_fkey"
            columns: ["child_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_groupings_parent_org_id_fkey"
            columns: ["parent_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisation_admins: {
        Row: {
          active: boolean
          created_at: string
          granted_by: string | null
          id: string
          notes: string | null
          org_id: string
          role: Database["public"]["Enums"]["org_admin_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          granted_by?: string | null
          id?: string
          notes?: string | null
          org_id: string
          role: Database["public"]["Enums"]["org_admin_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          granted_by?: string | null
          id?: string
          notes?: string | null
          org_id?: string
          role?: Database["public"]["Enums"]["org_admin_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organisation_admins_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisation_relationships: {
        Row: {
          child_org_id: string
          created_at: string
          effective_from: string
          effective_to: string | null
          id: string
          parent_org_id: string
          relationship: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          child_org_id: string
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          parent_org_id: string
          relationship?: string
          updated_at?: string
        }
        Update: {
          child_org_id?: string
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          parent_org_id?: string
          relationship?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organisation_relationships_child_org_id_fkey"
            columns: ["child_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organisation_relationships_parent_org_id_fkey"
            columns: ["parent_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisation_settings: {
        Row: {
          created_at: string
          default_association_fee_cents: number
          default_entry_fee_cents: number
          default_federation_fee_cents: number
          default_host_share_pct: number
          finance_contact_email: string | null
          finance_contact_name: string | null
          notes: string | null
          org_id: string
          payout_reference: string | null
          provisional_enabled: boolean
          provisional_min_matches: number
          provisional_start_points: number
          require_competitive_licence: boolean
          require_sanctioning: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_association_fee_cents?: number
          default_entry_fee_cents?: number
          default_federation_fee_cents?: number
          default_host_share_pct?: number
          finance_contact_email?: string | null
          finance_contact_name?: string | null
          notes?: string | null
          org_id: string
          payout_reference?: string | null
          provisional_enabled?: boolean
          provisional_min_matches?: number
          provisional_start_points?: number
          require_competitive_licence?: boolean
          require_sanctioning?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_association_fee_cents?: number
          default_entry_fee_cents?: number
          default_federation_fee_cents?: number
          default_host_share_pct?: number
          finance_contact_email?: string | null
          finance_contact_name?: string | null
          notes?: string | null
          org_id?: string
          payout_reference?: string | null
          provisional_enabled?: boolean
          provisional_min_matches?: number
          provisional_start_points?: number
          require_competitive_licence?: boolean
          require_sanctioning?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organisation_settings_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisations: {
        Row: {
          abbreviation: string | null
          active: boolean
          club_id: string | null
          contact_email: string | null
          contact_phone: string | null
          country: string
          created_at: string
          id: string
          is_internal_league: boolean
          kind: Database["public"]["Enums"]["org_kind"]
          league_association_id: string | null
          logo_url: string | null
          metadata: NonNullable<Json>
          name: string
          platform_association_id: string | null
          slug: string | null
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          abbreviation?: string | null
          active?: boolean
          club_id?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          country?: string
          created_at?: string
          id?: string
          is_internal_league?: boolean
          kind: Database["public"]["Enums"]["org_kind"]
          league_association_id?: string | null
          logo_url?: string | null
          metadata?: NonNullable<Json>
          name: string
          platform_association_id?: string | null
          slug?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          abbreviation?: string | null
          active?: boolean
          club_id?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          country?: string
          created_at?: string
          id?: string
          is_internal_league?: boolean
          kind?: Database["public"]["Enums"]["org_kind"]
          league_association_id?: string | null
          logo_url?: string | null
          metadata?: NonNullable<Json>
          name?: string
          platform_association_id?: string | null
          slug?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organisations_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organisations_league_association_id_fkey"
            columns: ["league_association_id"]
            isOneToOne: false
            referencedRelation: "association_member_affiliations_v"
            referencedColumns: ["league_association_id"]
          },
          {
            foreignKeyName: "organisations_league_association_id_fkey"
            columns: ["league_association_id"]
            isOneToOne: false
            referencedRelation: "league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organisations_platform_association_id_fkey"
            columns: ["platform_association_id"]
            isOneToOne: false
            referencedRelation: "platform_league_associations"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_campaigns: {
        Row: {
          audience_filter: NonNullable<Json>
          body_html: string
          created_at: string
          created_by: string | null
          daily_cap: number
          id: string
          last_run_at: string | null
          name: string
          preheader: string | null
          rate_window_hours: number
          send_delay_ms: number
          status: string
          subject: string
          updated_at: string
          video_desktop_url: string | null
          video_mobile_url: string | null
          video_thumb_url: string | null
        }
        ComputedFields: never
        Insert: {
          audience_filter?: NonNullable<Json>
          body_html?: string
          created_at?: string
          created_by?: string | null
          daily_cap?: number
          id?: string
          last_run_at?: string | null
          name: string
          preheader?: string | null
          rate_window_hours?: number
          send_delay_ms?: number
          status?: string
          subject?: string
          updated_at?: string
          video_desktop_url?: string | null
          video_mobile_url?: string | null
          video_thumb_url?: string | null
        }
        Update: {
          audience_filter?: NonNullable<Json>
          body_html?: string
          created_at?: string
          created_by?: string | null
          daily_cap?: number
          id?: string
          last_run_at?: string | null
          name?: string
          preheader?: string | null
          rate_window_hours?: number
          send_delay_ms?: number
          status?: string
          subject?: string
          updated_at?: string
          video_desktop_url?: string | null
          video_mobile_url?: string | null
          video_thumb_url?: string | null
        }
        Relationships: []
      }
      outreach_contacts: {
        Row: {
          bounced: boolean
          created_at: string
          email: string
          id: string
          is_primary: boolean
          name: string | null
          opted_out: boolean
          phone: string | null
          prospect_id: string
          role: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bounced?: boolean
          created_at?: string
          email: string
          id?: string
          is_primary?: boolean
          name?: string | null
          opted_out?: boolean
          phone?: string | null
          prospect_id: string
          role?: string | null
          updated_at?: string
        }
        Update: {
          bounced?: boolean
          created_at?: string
          email?: string
          id?: string
          is_primary?: boolean
          name?: string | null
          opted_out?: boolean
          phone?: string | null
          prospect_id?: string
          role?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_contacts_prospect_id_fkey"
            columns: ["prospect_id"]
            isOneToOne: false
            referencedRelation: "outreach_prospects"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_events: {
        Row: {
          campaign_id: string | null
          contact_id: string | null
          created_at: string
          event_type: string
          id: string
          recipient_id: string | null
          url: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          contact_id?: string | null
          created_at?: string
          event_type: string
          id?: string
          recipient_id?: string | null
          url?: string | null
          user_agent?: string | null
        }
        Update: {
          campaign_id?: string | null
          contact_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          recipient_id?: string | null
          url?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "outreach_events_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "outreach_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_events_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "outreach_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_events_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "outreach_recipients"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_links: {
        Row: {
          campaign_id: string
          created_at: string
          id: string
          label: string | null
          target_url: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          id?: string
          label?: string | null
          target_url: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          id?: string
          label?: string | null
          target_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_links_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "outreach_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_prospects: {
        Row: {
          association: string | null
          city: string | null
          club_name: string
          club_subdomain: string | null
          country: string
          courts: number | null
          created_at: string
          follow_up_date: string | null
          id: string
          is_nsa: boolean
          last_contacted_at: string | null
          notes: string | null
          owner_user_id: string | null
          source: string | null
          status: string
          tags: string[]
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          association?: string | null
          city?: string | null
          club_name: string
          club_subdomain?: string | null
          country?: string
          courts?: number | null
          created_at?: string
          follow_up_date?: string | null
          id?: string
          is_nsa?: boolean
          last_contacted_at?: string | null
          notes?: string | null
          owner_user_id?: string | null
          source?: string | null
          status?: string
          tags?: string[]
          updated_at?: string
          website?: string | null
        }
        Update: {
          association?: string | null
          city?: string | null
          club_name?: string
          club_subdomain?: string | null
          country?: string
          courts?: number | null
          created_at?: string
          follow_up_date?: string | null
          id?: string
          is_nsa?: boolean
          last_contacted_at?: string | null
          notes?: string | null
          owner_user_id?: string | null
          source?: string | null
          status?: string
          tags?: string[]
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      outreach_recipients: {
        Row: {
          campaign_id: string
          click_count: number
          contact_id: string
          created_at: string
          email: string
          error_message: string | null
          first_clicked_at: string | null
          first_opened_at: string | null
          follow_up_date: string | null
          id: string
          last_opened_at: string | null
          open_count: number
          prospect_id: string
          reply_note: string | null
          reply_status: string | null
          send_status: string
          sent_at: string | null
          unsubscribed_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          click_count?: number
          contact_id: string
          created_at?: string
          email: string
          error_message?: string | null
          first_clicked_at?: string | null
          first_opened_at?: string | null
          follow_up_date?: string | null
          id?: string
          last_opened_at?: string | null
          open_count?: number
          prospect_id: string
          reply_note?: string | null
          reply_status?: string | null
          send_status?: string
          sent_at?: string | null
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          click_count?: number
          contact_id?: string
          created_at?: string
          email?: string
          error_message?: string | null
          first_clicked_at?: string | null
          first_opened_at?: string | null
          follow_up_date?: string | null
          id?: string
          last_opened_at?: string | null
          open_count?: number
          prospect_id?: string
          reply_note?: string | null
          reply_status?: string | null
          send_status?: string
          sent_at?: string | null
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "outreach_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_recipients_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "outreach_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_recipients_prospect_id_fkey"
            columns: ["prospect_id"]
            isOneToOne: false
            referencedRelation: "outreach_prospects"
            referencedColumns: ["id"]
          },
        ]
      }
      payfast_payment_sessions: {
        Row: {
          amount: number
          champ_registration_id: string | null
          club_id: string
          club_member_id: string
          completed_at: string | null
          created_at: string
          currency: string
          description: string | null
          fee_ids: string[]
          id: string
          is_tokenisation: boolean
          mandate_id: string | null
          payfast_payment_id: string | null
          payfast_redirect_url: string | null
          purpose: string
          status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          champ_registration_id?: string | null
          club_id: string
          club_member_id: string
          completed_at?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          fee_ids?: string[]
          id?: string
          is_tokenisation?: boolean
          mandate_id?: string | null
          payfast_payment_id?: string | null
          payfast_redirect_url?: string | null
          purpose: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          champ_registration_id?: string | null
          club_id?: string
          club_member_id?: string
          completed_at?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          fee_ids?: string[]
          id?: string
          is_tokenisation?: boolean
          mandate_id?: string | null
          payfast_payment_id?: string | null
          payfast_redirect_url?: string | null
          purpose?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payfast_payment_sessions_mandate_id_fkey"
            columns: ["mandate_id"]
            isOneToOne: false
            referencedRelation: "stitch_mandates"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_gateway_fee_defaults: {
        Row: {
          add_vat: boolean
          fee_fixed: number
          fee_pct: number
          label: string
          method: string
          provider: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          add_vat?: boolean
          fee_fixed?: number
          fee_pct: number
          label: string
          method: string
          provider: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          add_vat?: boolean
          fee_fixed?: number
          fee_pct?: number
          label?: string
          method?: string
          provider?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      paynow_payment_sessions: {
        Row: {
          amount: number
          champ_registration_id: string | null
          club_id: string
          club_member_id: string
          completed_at: string | null
          created_at: string
          currency: string
          description: string | null
          fee_ids: string[]
          id: string
          paynow_poll_url: string | null
          paynow_redirect_url: string | null
          paynow_reference: string | null
          purpose: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          champ_registration_id?: string | null
          club_id: string
          club_member_id: string
          completed_at?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          fee_ids?: string[]
          id?: string
          paynow_poll_url?: string | null
          paynow_redirect_url?: string | null
          paynow_reference?: string | null
          purpose: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          champ_registration_id?: string | null
          club_id?: string
          club_member_id?: string
          completed_at?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          fee_ids?: string[]
          id?: string
          paynow_poll_url?: string | null
          paynow_redirect_url?: string | null
          paynow_reference?: string | null
          purpose?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "paynow_payment_sessions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paynow_payment_sessions_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      people: {
        Row: {
          auth_user_id: string | null
          created_at: string
          email: string | null
          first_name: string | null
          full_name: string
          gender: string | null
          id: string
          last_name: string | null
          merged_into_person_id: string | null
          national_player_number: string | null
          nationality: string | null
          phone: string | null
          ssa_membership_checked_at: string | null
          ssa_membership_number: string | null
          ssa_membership_source: string | null
          ssa_membership_status: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id?: string | null
          created_at?: string
          email?: string | null
          first_name?: string | null
          full_name: string
          gender?: string | null
          id?: string
          last_name?: string | null
          merged_into_person_id?: string | null
          national_player_number?: string | null
          nationality?: string | null
          phone?: string | null
          ssa_membership_checked_at?: string | null
          ssa_membership_number?: string | null
          ssa_membership_source?: string | null
          ssa_membership_status?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          auth_user_id?: string | null
          created_at?: string
          email?: string | null
          first_name?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          last_name?: string | null
          merged_into_person_id?: string | null
          national_player_number?: string | null
          nationality?: string | null
          phone?: string | null
          ssa_membership_checked_at?: string | null
          ssa_membership_number?: string | null
          ssa_membership_source?: string | null
          ssa_membership_status?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "people_merged_into_person_id_fkey"
            columns: ["merged_into_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_merged_into_person_id_fkey"
            columns: ["merged_into_person_id"]
            isOneToOne: false
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      people_duplicate_dismissals: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          person_a_id: string
          person_b_id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          person_a_id: string
          person_b_id: string
          reason?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          person_a_id?: string
          person_b_id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "people_duplicate_dismissals_person_a_id_fkey"
            columns: ["person_a_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_duplicate_dismissals_person_a_id_fkey"
            columns: ["person_a_id"]
            isOneToOne: false
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_duplicate_dismissals_person_b_id_fkey"
            columns: ["person_b_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_duplicate_dismissals_person_b_id_fkey"
            columns: ["person_b_id"]
            isOneToOne: false
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      people_private: {
        Row: {
          created_at: string
          date_of_birth: string | null
          id_number: string | null
          person_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date_of_birth?: string | null
          id_number?: string | null
          person_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          date_of_birth?: string | null
          id_number?: string | null
          person_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "people_private_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_private_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      permission_events: {
        Row: {
          actor_member_id: string | null
          actor_user_id: string | null
          capability_key: string | null
          club_id: string
          created_at: string
          detail: NonNullable<Json>
          event_type: string
          id: string
          office: string | null
          role_name: string | null
          target_member_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_member_id?: string | null
          actor_user_id?: string | null
          capability_key?: string | null
          club_id: string
          created_at?: string
          detail?: NonNullable<Json>
          event_type: string
          id?: string
          office?: string | null
          role_name?: string | null
          target_member_id?: string | null
        }
        Update: {
          actor_member_id?: string | null
          actor_user_id?: string | null
          capability_key?: string | null
          club_id?: string
          created_at?: string
          detail?: NonNullable<Json>
          event_type?: string
          id?: string
          office?: string | null
          role_name?: string | null
          target_member_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "permission_events_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      permission_inventory_snapshots: {
        Row: {
          club_id: string
          created_at: string
          id: string
          snapshot: NonNullable<Json>
          stage: string
          taken_by: string | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          snapshot: NonNullable<Json>
          stage: string
          taken_by?: string | null
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          snapshot?: NonNullable<Json>
          stage?: string
          taken_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "permission_inventory_snapshots_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      permission_shadow_log: {
        Row: {
          capability_key: string
          club_id: string
          context: NonNullable<Json>
          created_at: string
          id: string
          legacy_answer: boolean
          new_answer: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          capability_key: string
          club_id: string
          context?: NonNullable<Json>
          created_at?: string
          id?: string
          legacy_answer: boolean
          new_answer: boolean
          user_id: string
        }
        Update: {
          capability_key?: string
          club_id?: string
          context?: NonNullable<Json>
          created_at?: string
          id?: string
          legacy_answer?: boolean
          new_answer?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "permission_shadow_log_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      person_affiliations: {
        Row: {
          affiliation_status: string
          billing_enabled: boolean
          created_at: string
          fee_amount: number | null
          id: string
          licence_product_id: string | null
          licence_status: string
          licence_type: string | null
          licence_valid_from: string | null
          licence_valid_to: string | null
          notes: string | null
          org_id: string
          person_id: string
          season_year: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affiliation_status?: string
          billing_enabled?: boolean
          created_at?: string
          fee_amount?: number | null
          id?: string
          licence_product_id?: string | null
          licence_status?: string
          licence_type?: string | null
          licence_valid_from?: string | null
          licence_valid_to?: string | null
          notes?: string | null
          org_id: string
          person_id: string
          season_year: number
          updated_at?: string
        }
        Update: {
          affiliation_status?: string
          billing_enabled?: boolean
          created_at?: string
          fee_amount?: number | null
          id?: string
          licence_product_id?: string | null
          licence_status?: string
          licence_type?: string | null
          licence_valid_from?: string | null
          licence_valid_to?: string | null
          notes?: string | null
          org_id?: string
          person_id?: string
          season_year?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_affiliations_licence_product_id_fkey"
            columns: ["licence_product_id"]
            isOneToOne: false
            referencedRelation: "national_licence_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_affiliations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_affiliations_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_affiliations_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      person_contact_sharing: {
        Row: {
          adult_confirmed: boolean
          consented_at: string | null
          guardian_confirmed_at: string | null
          guardian_name: string | null
          guardian_phone: string | null
          person_id: string
          share_with_opponents: boolean
          source: string | null
          updated_at: string
          updated_by: string | null
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          adult_confirmed?: boolean
          consented_at?: string | null
          guardian_confirmed_at?: string | null
          guardian_name?: string | null
          guardian_phone?: string | null
          person_id: string
          share_with_opponents?: boolean
          source?: string | null
          updated_at?: string
          updated_by?: string | null
          withdrawn_at?: string | null
        }
        Update: {
          adult_confirmed?: boolean
          consented_at?: string | null
          guardian_confirmed_at?: string | null
          guardian_name?: string | null
          guardian_phone?: string | null
          person_id?: string
          share_with_opponents?: boolean
          source?: string | null
          updated_at?: string
          updated_by?: string | null
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "person_contact_sharing_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_contact_sharing_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      person_contact_sharing_audit: {
        Row: {
          actor: string | null
          at: string
          guardian: boolean
          id: string
          person_id: string
          share: boolean
          source: string | null
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          at?: string
          guardian?: boolean
          id?: string
          person_id: string
          share: boolean
          source?: string | null
        }
        Update: {
          actor?: string | null
          at?: string
          guardian?: boolean
          id?: string
          person_id?: string
          share?: boolean
          source?: string | null
        }
        Relationships: []
      }
      platform_change_log: {
        Row: {
          area: string
          audience_hint: string
          changed_on: string
          created_at: string
          created_by: string | null
          id: string
          summary: string
          title: string
        }
        ComputedFields: never
        Insert: {
          area?: string
          audience_hint?: string
          changed_on?: string
          created_at?: string
          created_by?: string | null
          id?: string
          summary?: string
          title: string
        }
        Update: {
          area?: string
          audience_hint?: string
          changed_on?: string
          created_at?: string
          created_by?: string | null
          id?: string
          summary?: string
          title?: string
        }
        Relationships: []
      }
      platform_league_associations: {
        Row: {
          created_at: string
          external_season: string | null
          external_source: string | null
          id: string
          is_internal: boolean
          last_fixtures_sync_at: string | null
          last_fixtures_sync_summary: string | null
          last_members_sync_at: string | null
          last_members_sync_summary: string | null
          name: string
          region: string
          season_year: number
          short_code: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          external_season?: string | null
          external_source?: string | null
          id?: string
          is_internal?: boolean
          last_fixtures_sync_at?: string | null
          last_fixtures_sync_summary?: string | null
          last_members_sync_at?: string | null
          last_members_sync_summary?: string | null
          name: string
          region?: string
          season_year?: number
          short_code: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          external_season?: string | null
          external_source?: string | null
          id?: string
          is_internal?: boolean
          last_fixtures_sync_at?: string | null
          last_fixtures_sync_summary?: string | null
          last_members_sync_at?: string | null
          last_members_sync_summary?: string | null
          name?: string
          region?: string
          season_year?: number
          short_code?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_league_fixtures: {
        Row: {
          association_id: string
          away_team_code: string
          away_team_id: string | null
          away_team_name_snapshot: string | null
          booking_id: string | null
          court_id: number | null
          created_at: string
          division: string
          end_time: string | null
          external_id: string | null
          fixture_date: string
          game_scores: string | null
          home_team_code: string
          home_team_id: string | null
          home_team_name_snapshot: string | null
          id: string
          notes: string | null
          nsa_fixture_id: number | null
          nsa_submission_notes: string | null
          nsa_submitted_at: string | null
          nsa_submitted_by: string | null
          round_id: string | null
          score: string | null
          season_id: string | null
          start_time: string | null
          status: string
          updated_at: string
          venue_name: string
          winner_team_code: string | null
        }
        ComputedFields: never
        Insert: {
          association_id: string
          away_team_code: string
          away_team_id?: string | null
          away_team_name_snapshot?: string | null
          booking_id?: string | null
          court_id?: number | null
          created_at?: string
          division: string
          end_time?: string | null
          external_id?: string | null
          fixture_date: string
          game_scores?: string | null
          home_team_code: string
          home_team_id?: string | null
          home_team_name_snapshot?: string | null
          id?: string
          notes?: string | null
          nsa_fixture_id?: number | null
          nsa_submission_notes?: string | null
          nsa_submitted_at?: string | null
          nsa_submitted_by?: string | null
          round_id?: string | null
          score?: string | null
          season_id?: string | null
          start_time?: string | null
          status?: string
          updated_at?: string
          venue_name: string
          winner_team_code?: string | null
        }
        Update: {
          association_id?: string
          away_team_code?: string
          away_team_id?: string | null
          away_team_name_snapshot?: string | null
          booking_id?: string | null
          court_id?: number | null
          created_at?: string
          division?: string
          end_time?: string | null
          external_id?: string | null
          fixture_date?: string
          game_scores?: string | null
          home_team_code?: string
          home_team_id?: string | null
          home_team_name_snapshot?: string | null
          id?: string
          notes?: string | null
          nsa_fixture_id?: number | null
          nsa_submission_notes?: string | null
          nsa_submitted_at?: string | null
          nsa_submitted_by?: string | null
          round_id?: string | null
          score?: string | null
          season_id?: string | null
          start_time?: string | null
          status?: string
          updated_at?: string
          venue_name?: string
          winner_team_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "platform_league_fixtures_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "platform_league_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_league_fixtures_away_team_id_fkey"
            columns: ["away_team_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_league_fixtures_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_league_fixtures_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_league_fixtures_home_team_id_fkey"
            columns: ["home_team_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_league_fixtures_nsa_submitted_by_fkey"
            columns: ["nsa_submitted_by"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_league_fixtures_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "league_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_league_fixtures_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_league_members: {
        Row: {
          affiliation: string
          association_id: string
          club_name: string
          created_at: string
          first_name: string
          id: string
          league_matches: number | null
          qualifications: string | null
          surname: string
          updated_at: string
          user_code: string
          user_state: string
        }
        ComputedFields: never
        Insert: {
          affiliation?: string
          association_id: string
          club_name?: string
          created_at?: string
          first_name: string
          id?: string
          league_matches?: number | null
          qualifications?: string | null
          surname: string
          updated_at?: string
          user_code: string
          user_state?: string
        }
        Update: {
          affiliation?: string
          association_id?: string
          club_name?: string
          created_at?: string
          first_name?: string
          id?: string
          league_matches?: number | null
          qualifications?: string | null
          surname?: string
          updated_at?: string
          user_code?: string
          user_state?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_league_members_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "platform_league_associations"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_subscription_invoices: {
        Row: {
          billing_cycle: string
          billing_details: Json | null
          billing_month: string | null
          club_id: string
          created_at: string
          currency: string
          display_currency: string | null
          display_price_per_member: number | null
          display_total: number | null
          due_date: string | null
          eft_proof_path: string | null
          eft_proof_uploaded_at: string | null
          eft_proof_uploaded_by: string | null
          eft_review_note: string | null
          eft_review_status: string | null
          eft_reviewed_at: string | null
          eft_reviewed_by: string | null
          email_sent_at: string | null
          email_status: string | null
          fx_rate_to_zar: number | null
          id: string
          invoice_kind: string
          invoice_number: string
          issued_at: string
          line_items: NonNullable<Json>
          member_count: number
          minimum_charge: number
          paid_at: string | null
          period_end: string
          period_start: string
          plan_id: string | null
          plan_name: string
          price_per_member: number
          snapshot: Json | null
          status: string
          stitch_payment_id: string | null
          stitch_payment_link: string | null
          subscription_amount: number
          subscription_id: string | null
          subtotal: number
          total: number
          updated_at: string
          vat_amount: number
          whatsapp_amount: number
          whatsapp_message_count: number
        }
        ComputedFields: never
        Insert: {
          billing_cycle: string
          billing_details?: Json | null
          billing_month?: string | null
          club_id: string
          created_at?: string
          currency?: string
          display_currency?: string | null
          display_price_per_member?: number | null
          display_total?: number | null
          due_date?: string | null
          eft_proof_path?: string | null
          eft_proof_uploaded_at?: string | null
          eft_proof_uploaded_by?: string | null
          eft_review_note?: string | null
          eft_review_status?: string | null
          eft_reviewed_at?: string | null
          eft_reviewed_by?: string | null
          email_sent_at?: string | null
          email_status?: string | null
          fx_rate_to_zar?: number | null
          id?: string
          invoice_kind?: string
          invoice_number: string
          issued_at?: string
          line_items?: NonNullable<Json>
          member_count?: number
          minimum_charge?: number
          paid_at?: string | null
          period_end: string
          period_start: string
          plan_id?: string | null
          plan_name: string
          price_per_member?: number
          snapshot?: Json | null
          status?: string
          stitch_payment_id?: string | null
          stitch_payment_link?: string | null
          subscription_amount?: number
          subscription_id?: string | null
          subtotal?: number
          total?: number
          updated_at?: string
          vat_amount?: number
          whatsapp_amount?: number
          whatsapp_message_count?: number
        }
        Update: {
          billing_cycle?: string
          billing_details?: Json | null
          billing_month?: string | null
          club_id?: string
          created_at?: string
          currency?: string
          display_currency?: string | null
          display_price_per_member?: number | null
          display_total?: number | null
          due_date?: string | null
          eft_proof_path?: string | null
          eft_proof_uploaded_at?: string | null
          eft_proof_uploaded_by?: string | null
          eft_review_note?: string | null
          eft_review_status?: string | null
          eft_reviewed_at?: string | null
          eft_reviewed_by?: string | null
          email_sent_at?: string | null
          email_status?: string | null
          fx_rate_to_zar?: number | null
          id?: string
          invoice_kind?: string
          invoice_number?: string
          issued_at?: string
          line_items?: NonNullable<Json>
          member_count?: number
          minimum_charge?: number
          paid_at?: string | null
          period_end?: string
          period_start?: string
          plan_id?: string | null
          plan_name?: string
          price_per_member?: number
          snapshot?: Json | null
          status?: string
          stitch_payment_id?: string | null
          stitch_payment_link?: string | null
          subscription_amount?: number
          subscription_id?: string | null
          subtotal?: number
          total?: number
          updated_at?: string
          vat_amount?: number
          whatsapp_amount?: number
          whatsapp_message_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "platform_subscription_invoices_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_subscription_invoices_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_subscription_invoices_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "club_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_update_campaigns: {
        Row: {
          action_label: string | null
          action_url: string | null
          audience_association_id: string | null
          audience_club_ids: string[]
          audience_member_ids: string[]
          audience_plan_id: string | null
          audience_type: string
          body_html: string
          channels: string[]
          created_at: string
          created_by: string | null
          failed_count: number
          id: string
          kind: string
          last_error: string | null
          name: string
          sent_at: string | null
          sent_count: number
          skipped_count: number
          status: string
          subject: string
          targeted_club_ids: string[]
          template_id: string | null
          total_recipients: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action_label?: string | null
          action_url?: string | null
          audience_association_id?: string | null
          audience_club_ids?: string[]
          audience_member_ids?: string[]
          audience_plan_id?: string | null
          audience_type?: string
          body_html?: string
          channels?: string[]
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          kind?: string
          last_error?: string | null
          name: string
          sent_at?: string | null
          sent_count?: number
          skipped_count?: number
          status?: string
          subject?: string
          targeted_club_ids?: string[]
          template_id?: string | null
          total_recipients?: number
          updated_at?: string
        }
        Update: {
          action_label?: string | null
          action_url?: string | null
          audience_association_id?: string | null
          audience_club_ids?: string[]
          audience_member_ids?: string[]
          audience_plan_id?: string | null
          audience_type?: string
          body_html?: string
          channels?: string[]
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          kind?: string
          last_error?: string | null
          name?: string
          sent_at?: string | null
          sent_count?: number
          skipped_count?: number
          status?: string
          subject?: string
          targeted_club_ids?: string[]
          template_id?: string | null
          total_recipients?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_update_campaigns_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "platform_update_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_update_recipients: {
        Row: {
          action_label: string | null
          action_url: string | null
          body: string | null
          campaign_id: string
          channel: string
          club_id: string | null
          club_member_id: string | null
          club_name: string | null
          created_at: string
          error_message: string | null
          id: string
          read_at: string | null
          recipient_name: string | null
          sent_at: string | null
          status: string
          subject: string | null
          target: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_label?: string | null
          action_url?: string | null
          body?: string | null
          campaign_id: string
          channel: string
          club_id?: string | null
          club_member_id?: string | null
          club_name?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          read_at?: string | null
          recipient_name?: string | null
          sent_at?: string | null
          status?: string
          subject?: string | null
          target?: string | null
          user_id?: string | null
        }
        Update: {
          action_label?: string | null
          action_url?: string | null
          body?: string | null
          campaign_id?: string
          channel?: string
          club_id?: string | null
          club_member_id?: string | null
          club_name?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          read_at?: string | null
          recipient_name?: string | null
          sent_at?: string | null
          status?: string
          subject?: string | null
          target?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "platform_update_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "platform_update_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_update_templates: {
        Row: {
          action_label: string | null
          action_url: string | null
          body_html: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action_label?: string | null
          action_url?: string | null
          body_html?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          subject?: string
          updated_at?: string
        }
        Update: {
          action_label?: string | null
          action_url?: string | null
          body_html?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      player_availability: {
        Row: {
          created_at: string
          day_of_week: number
          end_time: string
          id: string
          start_time: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day_of_week: number
          end_time: string
          id?: string
          start_time: string
          user_id: string
        }
        Update: {
          created_at?: string
          day_of_week?: number
          end_time?: string
          id?: string
          start_time?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          id: string
          losses: number
          matches_played: number
          name: string
          phone: string | null
          rank: number | null
          updated_at: string
          wins: number
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          id: string
          losses?: number
          matches_played?: number
          name?: string
          phone?: string | null
          rank?: number | null
          updated_at?: string
          wins?: number
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          id?: string
          losses?: number
          matches_played?: number
          name?: string
          phone?: string | null
          rank?: number | null
          updated_at?: string
          wins?: number
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      qr_short_codes: {
        Row: {
          active: boolean
          bar_item_id: string | null
          club_id: string
          code: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          bar_item_id?: string | null
          club_id: string
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          bar_item_id?: string | null
          club_id?: string
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "qr_short_codes_bar_item_id_fkey"
            columns: ["bar_item_id"]
            isOneToOne: false
            referencedRelation: "bar_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_short_codes_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      ranking_points_ledger: {
        Row: {
          balance_after: number
          club_id: string
          created_at: string
          created_by: string | null
          delta: number
          id: string
          member_id: string
          pending_id: string | null
          reason: string
          source_id: string | null
          source_type: string | null
        }
        ComputedFields: never
        Insert: {
          balance_after: number
          club_id: string
          created_at?: string
          created_by?: string | null
          delta: number
          id?: string
          member_id: string
          pending_id?: string | null
          reason: string
          source_id?: string | null
          source_type?: string | null
        }
        Update: {
          balance_after?: number
          club_id?: string
          created_at?: string
          created_by?: string | null
          delta?: number
          id?: string
          member_id?: string
          pending_id?: string | null
          reason?: string
          source_id?: string | null
          source_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ranking_points_ledger_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_points_ledger_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_points_ledger_pending_id_fkey"
            columns: ["pending_id"]
            isOneToOne: false
            referencedRelation: "ranking_points_pending"
            referencedColumns: ["id"]
          },
        ]
      }
      ranking_points_pending: {
        Row: {
          club_id: string
          created_at: string
          id: string
          loser_delta: number
          loser_member_id: string
          loser_rank_at_match: number | null
          match_source_id: string | null
          match_source_type: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submitted_by: string | null
          updated_at: string
          winner_delta: number
          winner_member_id: string
          winner_rank_at_match: number | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          loser_delta?: number
          loser_member_id: string
          loser_rank_at_match?: number | null
          match_source_id?: string | null
          match_source_type: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_by?: string | null
          updated_at?: string
          winner_delta: number
          winner_member_id: string
          winner_rank_at_match?: number | null
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          loser_delta?: number
          loser_member_id?: string
          loser_rank_at_match?: number | null
          match_source_id?: string | null
          match_source_type?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_by?: string | null
          updated_at?: string
          winner_delta?: number
          winner_member_id?: string
          winner_rank_at_match?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ranking_points_pending_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_points_pending_loser_member_id_fkey"
            columns: ["loser_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_points_pending_winner_member_id_fkey"
            columns: ["winner_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      ranking_rubber_points: {
        Row: {
          association_id: string | null
          base_points: number
          category: string | null
          created_at: string
          fixture_date: string
          games_against: number | null
          games_for: number | null
          id: string
          league_label: string | null
          league_weight: number
          nsa_fixture_id: number | null
          opponent_factor: number
          person_id: string | null
          player_code: string
          player_name: string | null
          points: number
          position: number | null
          position_weight: number
          season_year: number
          team_code: string | null
          won: boolean | null
        }
        ComputedFields: never
        Insert: {
          association_id?: string | null
          base_points?: number
          category?: string | null
          created_at?: string
          fixture_date: string
          games_against?: number | null
          games_for?: number | null
          id?: string
          league_label?: string | null
          league_weight?: number
          nsa_fixture_id?: number | null
          opponent_factor?: number
          person_id?: string | null
          player_code: string
          player_name?: string | null
          points?: number
          position?: number | null
          position_weight?: number
          season_year: number
          team_code?: string | null
          won?: boolean | null
        }
        Update: {
          association_id?: string | null
          base_points?: number
          category?: string | null
          created_at?: string
          fixture_date?: string
          games_against?: number | null
          games_for?: number | null
          id?: string
          league_label?: string | null
          league_weight?: number
          nsa_fixture_id?: number | null
          opponent_factor?: number
          person_id?: string | null
          player_code?: string
          player_name?: string | null
          points?: number
          position?: number | null
          position_weight?: number
          season_year?: number
          team_code?: string | null
          won?: boolean | null
        }
        Relationships: []
      }
      ranking_snapshot_entries: {
        Row: {
          association_id: string | null
          category: string | null
          club_label: string | null
          created_at: string
          id: string
          person_id: string | null
          player_code: string
          player_name: string | null
          previous_rank: number | null
          rank: number
          rubbers_counted: number
          score: number
          season_breakdown: NonNullable<Json>
          snapshot_id: string
        }
        ComputedFields: never
        Insert: {
          association_id?: string | null
          category?: string | null
          club_label?: string | null
          created_at?: string
          id?: string
          person_id?: string | null
          player_code: string
          player_name?: string | null
          previous_rank?: number | null
          rank: number
          rubbers_counted?: number
          score?: number
          season_breakdown?: NonNullable<Json>
          snapshot_id: string
        }
        Update: {
          association_id?: string | null
          category?: string | null
          club_label?: string | null
          created_at?: string
          id?: string
          person_id?: string | null
          player_code?: string
          player_name?: string | null
          previous_rank?: number | null
          rank?: number
          rubbers_counted?: number
          score?: number
          season_breakdown?: NonNullable<Json>
          snapshot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ranking_snapshot_entries_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "ranking_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      ranking_snapshots: {
        Row: {
          association_id: string | null
          basis_seasons: number[]
          computed_at: string
          created_at: string
          id: string
          player_count: number
          settings: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          association_id?: string | null
          basis_seasons?: number[]
          computed_at?: string
          created_at?: string
          id?: string
          player_count?: number
          settings?: NonNullable<Json>
        }
        Update: {
          association_id?: string | null
          basis_seasons?: number[]
          computed_at?: string
          created_at?: string
          id?: string
          player_count?: number
          settings?: NonNullable<Json>
        }
        Relationships: []
      }
      recurring_bookings: {
        Row: {
          active: boolean
          booking_type: string
          club_id: string | null
          court_id: number
          created_at: string
          day_of_week: number
          end_time: string
          id: string
          ops_note: string | null
          ops_purpose: string | null
          start_time: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          booking_type?: string
          club_id?: string | null
          court_id: number
          created_at?: string
          day_of_week: number
          end_time: string
          id?: string
          ops_note?: string | null
          ops_purpose?: string | null
          start_time: string
          user_id: string
        }
        Update: {
          active?: boolean
          booking_type?: string
          club_id?: string | null
          court_id?: number
          created_at?: string
          day_of_week?: number
          end_time?: string
          id?: string
          ops_note?: string | null
          ops_purpose?: string | null
          start_time?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_bookings_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_payment_audit: {
        Row: {
          action: string
          actor_id: string | null
          club_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          club_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          club_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
        }
        Relationships: []
      }
      reminder_log: {
        Row: {
          created_at: string
          id: string
          kind: string
          ref_id: string | null
          ref_table: string | null
          scheduled_for: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          ref_id?: string | null
          ref_table?: string | null
          scheduled_for?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          ref_id?: string | null
          ref_table?: string | null
          scheduled_for?: string
          user_id?: string
        }
        Relationships: []
      }
      role_capability_templates: {
        Row: {
          capability_key: string
          club_id: string | null
          created_at: string
          created_by: string | null
          id: string
          role_name: string
        }
        ComputedFields: never
        Insert: {
          capability_key: string
          club_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          role_name: string
        }
        Update: {
          capability_key?: string
          club_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          role_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_capability_templates_capability_key_fkey"
            columns: ["capability_key"]
            isOneToOne: false
            referencedRelation: "capability_catalogue"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "role_capability_templates_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      season_awards: {
        Row: {
          award_label: string
          award_type: string
          created_at: string
          id: string
          season_id: string
          stat_value: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          award_label?: string
          award_type: string
          created_at?: string
          id?: string
          season_id: string
          stat_value?: string | null
          user_id: string
        }
        Update: {
          award_label?: string
          award_type?: string
          created_at?: string
          id?: string
          season_id?: string
          stat_value?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "season_awards_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      seasons: {
        Row: {
          created_at: string
          end_date: string
          id: string
          name: string
          start_date: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          name: string
          start_date: string
          status?: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          name?: string
          start_date?: string
          status?: string
        }
        Relationships: []
      }
      shop_orders: {
        Row: {
          back_name: string
          bar_item_id: string
          club_id: string
          club_member_id: string | null
          created_at: string
          fit: string
          guest_name: string | null
          guest_phone: string | null
          guest_tab_id: string | null
          id: string
          request_id: string
          size: string
          source: string
          status: string
          unit_cost: number
          unit_price: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          back_name: string
          bar_item_id: string
          club_id: string
          club_member_id?: string | null
          created_at?: string
          fit: string
          guest_name?: string | null
          guest_phone?: string | null
          guest_tab_id?: string | null
          id?: string
          request_id: string
          size: string
          source?: string
          status?: string
          unit_cost?: number
          unit_price: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          back_name?: string
          bar_item_id?: string
          club_id?: string
          club_member_id?: string | null
          created_at?: string
          fit?: string
          guest_name?: string | null
          guest_phone?: string | null
          guest_tab_id?: string | null
          id?: string
          request_id?: string
          size?: string
          source?: string
          status?: string
          unit_cost?: number
          unit_price?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shop_orders_bar_item_id_fkey"
            columns: ["bar_item_id"]
            isOneToOne: false
            referencedRelation: "bar_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_guest_tab_id_fkey"
            columns: ["guest_tab_id"]
            isOneToOne: false
            referencedRelation: "bar_guest_tabs"
            referencedColumns: ["id"]
          },
        ]
      }
      smart_tournament_drafts: {
        Row: {
          conversation: NonNullable<Json>
          created_at: string
          created_by: string
          created_tournament_id: string | null
          definition: NonNullable<Json>
          id: string
          last_tab: string | null
          mode: string
          owner_id: string | null
          owner_kind: string
          revision: number
          status: string
          title: string
          updated_at: string
          validation: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          conversation?: NonNullable<Json>
          created_at?: string
          created_by?: string
          created_tournament_id?: string | null
          definition?: NonNullable<Json>
          id?: string
          last_tab?: string | null
          mode?: string
          owner_id?: string | null
          owner_kind?: string
          revision?: number
          status?: string
          title?: string
          updated_at?: string
          validation?: NonNullable<Json>
        }
        Update: {
          conversation?: NonNullable<Json>
          created_at?: string
          created_by?: string
          created_tournament_id?: string | null
          definition?: NonNullable<Json>
          id?: string
          last_tab?: string | null
          mode?: string
          owner_id?: string | null
          owner_kind?: string
          revision?: number
          status?: string
          title?: string
          updated_at?: string
          validation?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "smart_tournament_drafts_created_tournament_id_fkey"
            columns: ["created_tournament_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "smart_tournament_drafts_created_tournament_id_fkey"
            columns: ["created_tournament_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "smart_tournament_drafts_created_tournament_id_fkey"
            columns: ["created_tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_send_log: {
        Row: {
          billable: boolean
          body: string | null
          club_id: string | null
          created_at: string
          error: string | null
          from_sender: string | null
          id: string
          kind: string | null
          member_id: string | null
          platform_invoice_id: string | null
          provider: string | null
          provider_ref: string | null
          segments: number
          sent_by: string | null
          status: string
          to_phone: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          billable?: boolean
          body?: string | null
          club_id?: string | null
          created_at?: string
          error?: string | null
          from_sender?: string | null
          id?: string
          kind?: string | null
          member_id?: string | null
          platform_invoice_id?: string | null
          provider?: string | null
          provider_ref?: string | null
          segments?: number
          sent_by?: string | null
          status?: string
          to_phone: string
          unit_cost?: number
        }
        Update: {
          billable?: boolean
          body?: string | null
          club_id?: string | null
          created_at?: string
          error?: string | null
          from_sender?: string | null
          id?: string
          kind?: string | null
          member_id?: string | null
          platform_invoice_id?: string | null
          provider?: string | null
          provider_ref?: string | null
          segments?: number
          sent_by?: string | null
          status?: string
          to_phone?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "sms_send_log_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sms_send_log_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sms_send_log_platform_invoice_id_fkey"
            columns: ["platform_invoice_id"]
            isOneToOne: false
            referencedRelation: "platform_subscription_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      sportyhq_lookup_attempts: {
        Row: {
          attempts: number
          club_member_id: string
          created_at: string
          id: string
          last_attempt_at: string | null
          last_message: string | null
          last_status: string | null
          person_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          club_member_id: string
          created_at?: string
          id?: string
          last_attempt_at?: string | null
          last_message?: string | null
          last_status?: string | null
          person_id?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          club_member_id?: string
          created_at?: string
          id?: string
          last_attempt_at?: string | null
          last_message?: string | null
          last_status?: string | null
          person_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sportyhq_lookup_attempts_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: true
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      sportyhq_org_members: {
        Row: {
          age: number | null
          birthday: string | null
          club_label: string | null
          created_at: string
          date_of_birth: string | null
          gender: string | null
          handedness: string | null
          id: string
          last_seen_at: string
          match_confidence: string | null
          matched_club_member_id: string | null
          matched_person_id: string | null
          matches_all_time: number | null
          matches_ytd: number | null
          name: string
          nationality: string | null
          nickname: string | null
          org_id: string
          profile_fetched_at: string | null
          profile_path: string | null
          rank_confidence: string | null
          rank_points: number | null
          rank_position: number | null
          ranking_slug: string | null
          rankings: Json | null
          rating: number | null
          rating_confidence: number | null
          sportyhq_user_id: number | null
          status: string
          updated_at: string
          wins_all_time: number | null
        }
        ComputedFields: never
        Insert: {
          age?: number | null
          birthday?: string | null
          club_label?: string | null
          created_at?: string
          date_of_birth?: string | null
          gender?: string | null
          handedness?: string | null
          id?: string
          last_seen_at?: string
          match_confidence?: string | null
          matched_club_member_id?: string | null
          matched_person_id?: string | null
          matches_all_time?: number | null
          matches_ytd?: number | null
          name: string
          nationality?: string | null
          nickname?: string | null
          org_id: string
          profile_fetched_at?: string | null
          profile_path?: string | null
          rank_confidence?: string | null
          rank_points?: number | null
          rank_position?: number | null
          ranking_slug?: string | null
          rankings?: Json | null
          rating?: number | null
          rating_confidence?: number | null
          sportyhq_user_id?: number | null
          status?: string
          updated_at?: string
          wins_all_time?: number | null
        }
        Update: {
          age?: number | null
          birthday?: string | null
          club_label?: string | null
          created_at?: string
          date_of_birth?: string | null
          gender?: string | null
          handedness?: string | null
          id?: string
          last_seen_at?: string
          match_confidence?: string | null
          matched_club_member_id?: string | null
          matched_person_id?: string | null
          matches_all_time?: number | null
          matches_ytd?: number | null
          name?: string
          nationality?: string | null
          nickname?: string | null
          org_id?: string
          profile_fetched_at?: string | null
          profile_path?: string | null
          rank_confidence?: string | null
          rank_points?: number | null
          rank_position?: number | null
          ranking_slug?: string | null
          rankings?: Json | null
          rating?: number | null
          rating_confidence?: number | null
          sportyhq_user_id?: number | null
          status?: string
          updated_at?: string
          wins_all_time?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sportyhq_org_members_matched_club_member_id_fkey"
            columns: ["matched_club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sportyhq_org_members_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sportyhq_org_members_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sportyhq_org_members_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "sportyhq_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      sportyhq_orgs: {
        Row: {
          created_at: string
          id: string
          kind: string
          last_scraped_at: string
          location_label: string | null
          matched_club_id: string | null
          matched_org_id: string | null
          member_count: number | null
          name: string
          parent_key: string | null
          parent_org_id: string | null
          sportyhq_org_key: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          last_scraped_at?: string
          location_label?: string | null
          matched_club_id?: string | null
          matched_org_id?: string | null
          member_count?: number | null
          name: string
          parent_key?: string | null
          parent_org_id?: string | null
          sportyhq_org_key: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          last_scraped_at?: string
          location_label?: string | null
          matched_club_id?: string | null
          matched_org_id?: string | null
          member_count?: number | null
          name?: string
          parent_key?: string | null
          parent_org_id?: string | null
          sportyhq_org_key?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sportyhq_orgs_matched_club_id_fkey"
            columns: ["matched_club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sportyhq_orgs_matched_org_id_fkey"
            columns: ["matched_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sportyhq_orgs_parent_org_id_fkey"
            columns: ["parent_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      sportyhq_profiles: {
        Row: {
          age: number | null
          birthday: string | null
          club_label: string | null
          club_member_id: string | null
          clubs: NonNullable<Json>
          created_at: string
          fetched_at: string
          gender: string | null
          governing_bodies: NonNullable<Json>
          handedness: string | null
          id: string
          location_label: string | null
          matches_all_time: number | null
          matches_ytd: number | null
          name: string
          nationality: string | null
          nickname: string | null
          occupation: string | null
          person_id: string | null
          profile_path: string
          rankings: NonNullable<Json>
          rating: number | null
          rating_confidence: number | null
          sport: string
          sportyhq_user_id: number
          updated_at: string
          verified_at: string | null
          verified_by: string | null
          wins_all_time: number | null
        }
        ComputedFields: never
        Insert: {
          age?: number | null
          birthday?: string | null
          club_label?: string | null
          club_member_id?: string | null
          clubs?: NonNullable<Json>
          created_at?: string
          fetched_at?: string
          gender?: string | null
          governing_bodies?: NonNullable<Json>
          handedness?: string | null
          id?: string
          location_label?: string | null
          matches_all_time?: number | null
          matches_ytd?: number | null
          name: string
          nationality?: string | null
          nickname?: string | null
          occupation?: string | null
          person_id?: string | null
          profile_path: string
          rankings?: NonNullable<Json>
          rating?: number | null
          rating_confidence?: number | null
          sport?: string
          sportyhq_user_id: number
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          wins_all_time?: number | null
        }
        Update: {
          age?: number | null
          birthday?: string | null
          club_label?: string | null
          club_member_id?: string | null
          clubs?: NonNullable<Json>
          created_at?: string
          fetched_at?: string
          gender?: string | null
          governing_bodies?: NonNullable<Json>
          handedness?: string | null
          id?: string
          location_label?: string | null
          matches_all_time?: number | null
          matches_ytd?: number | null
          name?: string
          nationality?: string | null
          nickname?: string | null
          occupation?: string | null
          person_id?: string | null
          profile_path?: string
          rankings?: NonNullable<Json>
          rating?: number | null
          rating_confidence?: number | null
          sport?: string
          sportyhq_user_id?: number
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          wins_all_time?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sportyhq_profiles_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sportyhq_profiles_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sportyhq_profiles_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      sportyhq_tree_runs: {
        Row: {
          action: string
          association_org_id: string | null
          created_at: string
          finished_at: string | null
          id: string
          message: string | null
          orgs_found: number
          players_found: number
          sportyhq_org_id: string | null
          started_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          action: string
          association_org_id?: string | null
          created_at?: string
          finished_at?: string | null
          id?: string
          message?: string | null
          orgs_found?: number
          players_found?: number
          sportyhq_org_id?: string | null
          started_by?: string | null
          status?: string
        }
        Update: {
          action?: string
          association_org_id?: string | null
          created_at?: string
          finished_at?: string | null
          id?: string
          message?: string | null
          orgs_found?: number
          players_found?: number
          sportyhq_org_id?: string | null
          started_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "sportyhq_tree_runs_association_org_id_fkey"
            columns: ["association_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sportyhq_tree_runs_org_fk"
            columns: ["sportyhq_org_id"]
            isOneToOne: false
            referencedRelation: "sportyhq_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      stitch_collections: {
        Row: {
          amount_cents: number
          approval_required: boolean
          approved_at: string | null
          approved_by: string | null
          arrears_plan_id: string | null
          attempt_number: number
          club_id: string
          club_member_id: string
          created_at: string
          due_date: string
          failed_reason: string | null
          fee_payable_id: string | null
          gateway: string
          id: string
          mandate_id: string
          payfast_payment_id: string | null
          posted_at: string | null
          retry_of: string | null
          settled_at: string | null
          status: string
          stitch_collection_id: string | null
          submitted_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          approval_required?: boolean
          approved_at?: string | null
          approved_by?: string | null
          arrears_plan_id?: string | null
          attempt_number?: number
          club_id: string
          club_member_id: string
          created_at?: string
          due_date: string
          failed_reason?: string | null
          fee_payable_id?: string | null
          gateway?: string
          id?: string
          mandate_id: string
          payfast_payment_id?: string | null
          posted_at?: string | null
          retry_of?: string | null
          settled_at?: string | null
          status?: string
          stitch_collection_id?: string | null
          submitted_at?: string | null
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          approval_required?: boolean
          approved_at?: string | null
          approved_by?: string | null
          arrears_plan_id?: string | null
          attempt_number?: number
          club_id?: string
          club_member_id?: string
          created_at?: string
          due_date?: string
          failed_reason?: string | null
          fee_payable_id?: string | null
          gateway?: string
          id?: string
          mandate_id?: string
          payfast_payment_id?: string | null
          posted_at?: string | null
          retry_of?: string | null
          settled_at?: string | null
          status?: string
          stitch_collection_id?: string | null
          submitted_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stitch_collections_arrears_plan_id_fkey"
            columns: ["arrears_plan_id"]
            isOneToOne: false
            referencedRelation: "mandate_arrears_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stitch_collections_mandate_id_fkey"
            columns: ["mandate_id"]
            isOneToOne: false
            referencedRelation: "stitch_mandates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stitch_collections_retry_of_fkey"
            columns: ["retry_of"]
            isOneToOne: false
            referencedRelation: "stitch_collections"
            referencedColumns: ["id"]
          },
        ]
      }
      stitch_mandates: {
        Row: {
          auth_url: string | null
          authorised_at: string | null
          cancelled_at: string | null
          club_id: string
          club_member_id: string
          consecutive_failures: number
          created_at: string
          debit_day: number | null
          fee_category_id: string | null
          frequency: string
          gateway: string
          id: string
          initial_amount_cents: number | null
          initial_payment_tx_id: string | null
          last_collection_at: string | null
          last_failure_reason: string | null
          mandate_type: string
          max_amount_cents: number
          months_charged: number
          months_total: number | null
          next_charge_date: string | null
          payfast_token: string | null
          rail: string
          status: string
          stitch_mandate_id: string | null
          suspended_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_url?: string | null
          authorised_at?: string | null
          cancelled_at?: string | null
          club_id: string
          club_member_id: string
          consecutive_failures?: number
          created_at?: string
          debit_day?: number | null
          fee_category_id?: string | null
          frequency?: string
          gateway?: string
          id?: string
          initial_amount_cents?: number | null
          initial_payment_tx_id?: string | null
          last_collection_at?: string | null
          last_failure_reason?: string | null
          mandate_type?: string
          max_amount_cents: number
          months_charged?: number
          months_total?: number | null
          next_charge_date?: string | null
          payfast_token?: string | null
          rail: string
          status?: string
          stitch_mandate_id?: string | null
          suspended_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          auth_url?: string | null
          authorised_at?: string | null
          cancelled_at?: string | null
          club_id?: string
          club_member_id?: string
          consecutive_failures?: number
          created_at?: string
          debit_day?: number | null
          fee_category_id?: string | null
          frequency?: string
          gateway?: string
          id?: string
          initial_amount_cents?: number | null
          initial_payment_tx_id?: string | null
          last_collection_at?: string | null
          last_failure_reason?: string | null
          mandate_type?: string
          max_amount_cents?: number
          months_charged?: number
          months_total?: number | null
          next_charge_date?: string | null
          payfast_token?: string | null
          rail?: string
          status?: string
          stitch_mandate_id?: string | null
          suspended_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      stitch_onboarding_drafts: {
        Row: {
          board_members: NonNullable<Json>
          club_id: string
          club_url: string | null
          contact_cell: string | null
          contact_email: string | null
          contact_name: string | null
          created_at: string
          files: NonNullable<Json>
          id: string
          submitted_at: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          board_members?: NonNullable<Json>
          club_id: string
          club_url?: string | null
          contact_cell?: string | null
          contact_email?: string | null
          contact_name?: string | null
          created_at?: string
          files?: NonNullable<Json>
          id?: string
          submitted_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          board_members?: NonNullable<Json>
          club_id?: string
          club_url?: string | null
          contact_cell?: string | null
          contact_email?: string | null
          contact_name?: string | null
          created_at?: string
          files?: NonNullable<Json>
          id?: string
          submitted_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stitch_onboarding_drafts_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      stitch_payment_sessions: {
        Row: {
          amount: number
          champ_registration_id: string | null
          club_id: string
          club_member_id: string
          completed_at: string | null
          created_at: string
          description: string | null
          fee_ids: string[]
          id: string
          is_test: boolean
          metadata: NonNullable<Json>
          method: string
          payer_reference: string | null
          purpose: string
          status: string
          stitch_payment_id: string | null
          stitch_redirect_url: string | null
          stitch_request_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          champ_registration_id?: string | null
          club_id: string
          club_member_id: string
          completed_at?: string | null
          created_at?: string
          description?: string | null
          fee_ids?: string[]
          id?: string
          is_test?: boolean
          metadata?: NonNullable<Json>
          method?: string
          payer_reference?: string | null
          purpose: string
          status?: string
          stitch_payment_id?: string | null
          stitch_redirect_url?: string | null
          stitch_request_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          champ_registration_id?: string | null
          club_id?: string
          club_member_id?: string
          completed_at?: string | null
          created_at?: string
          description?: string | null
          fee_ids?: string[]
          id?: string
          is_test?: boolean
          metadata?: NonNullable<Json>
          method?: string
          payer_reference?: string | null
          purpose?: string
          status?: string
          stitch_payment_id?: string | null
          stitch_redirect_url?: string | null
          stitch_request_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stitch_payment_sessions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stitch_payment_sessions_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      stitch_webhook_quarantine: {
        Row: {
          club_id: string | null
          collection_id: string | null
          created_at: string
          error: string
          event_type: string | null
          id: string
          payload: Json | null
          resolved_at: string | null
          source: string
          svix_id: string | null
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          collection_id?: string | null
          created_at?: string
          error: string
          event_type?: string | null
          id?: string
          payload?: Json | null
          resolved_at?: string | null
          source?: string
          svix_id?: string | null
        }
        Update: {
          club_id?: string | null
          collection_id?: string | null
          created_at?: string
          error?: string
          event_type?: string | null
          id?: string
          payload?: Json | null
          resolved_at?: string | null
          source?: string
          svix_id?: string | null
        }
        Relationships: []
      }
      subscription_plans: {
        Row: {
          active: boolean
          billing_cycle: string
          created_at: string
          description: string | null
          id: string
          is_default: boolean
          max_billable_members: number | null
          minimum_charge: number
          name: string
          price_per_member: number
          trial_days: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          billing_cycle?: string
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          max_billable_members?: number | null
          minimum_charge?: number
          name: string
          price_per_member?: number
          trial_days?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          billing_cycle?: string
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          max_billable_members?: number | null
          minimum_charge?: number
          name?: string
          price_per_member?: number
          trial_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      subscription_variance_flags: {
        Row: {
          adjustment_amount: number | null
          adjustment_invoice_id: string | null
          baseline_member_count: number
          club_id: string
          created_at: string
          current_member_count: number
          id: string
          note: string | null
          resolved_at: string | null
          status: string
          threshold_pct: number
          updated_at: string
          variance_pct: number
        }
        ComputedFields: never
        Insert: {
          adjustment_amount?: number | null
          adjustment_invoice_id?: string | null
          baseline_member_count: number
          club_id: string
          created_at?: string
          current_member_count: number
          id?: string
          note?: string | null
          resolved_at?: string | null
          status?: string
          threshold_pct: number
          updated_at?: string
          variance_pct: number
        }
        Update: {
          adjustment_amount?: number | null
          adjustment_invoice_id?: string | null
          baseline_member_count?: number
          club_id?: string
          created_at?: string
          current_member_count?: number
          id?: string
          note?: string | null
          resolved_at?: string | null
          status?: string
          threshold_pct?: number
          updated_at?: string
          variance_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "subscription_variance_flags_adjustment_invoice_id_fkey"
            columns: ["adjustment_invoice_id"]
            isOneToOne: false
            referencedRelation: "platform_subscription_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_variance_flags_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          attachments: NonNullable<Json>
          body: string
          created_at: string
          id: string
          sender_id: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          body: string
          created_at?: string
          id?: string
          sender_id: string
          thread_id: string
        }
        Update: {
          attachments?: NonNullable<Json>
          body?: string
          created_at?: string
          id?: string
          sender_id?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "support_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      support_threads: {
        Row: {
          assigned_to: string | null
          created_at: string
          id: string
          last_message_at: string | null
          last_message_by: string | null
          last_message_preview: string | null
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          id?: string
          last_message_at?: string | null
          last_message_by?: string | null
          last_message_preview?: string | null
          status?: string
          subject?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          id?: string
          last_message_at?: string | null
          last_message_by?: string | null
          last_message_preview?: string | null
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      swiss_positional_pilot_draws: {
        Row: {
          byes: NonNullable<Json>
          category_key: string
          category_label: string
          club_id: string
          created_at: string
          created_by: string | null
          entrants: NonNullable<Json>
          fixtures: NonNullable<Json>
          id: string
          pilot_label: string
          results: NonNullable<Json>
          rounds: number
          schedule: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          byes?: NonNullable<Json>
          category_key: string
          category_label: string
          club_id: string
          created_at?: string
          created_by?: string | null
          entrants: NonNullable<Json>
          fixtures: NonNullable<Json>
          id?: string
          pilot_label: string
          results?: NonNullable<Json>
          rounds: number
          schedule?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          byes?: NonNullable<Json>
          category_key?: string
          category_label?: string
          club_id?: string
          created_at?: string
          created_by?: string | null
          entrants?: NonNullable<Json>
          fixtures?: NonNullable<Json>
          id?: string
          pilot_label?: string
          results?: NonNullable<Json>
          rounds?: number
          schedule?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "swiss_positional_pilot_draws_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      team_league_events: {
        Row: {
          club_id: string
          config: NonNullable<Json>
          created_at: string
          created_by: string | null
          id: string
          name: string
          results: NonNullable<Json>
          status: string
          teams: NonNullable<Json>
          tournament_id: string | null
          updated_at: string
          weeks: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          club_id: string
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          results?: NonNullable<Json>
          status?: string
          teams?: NonNullable<Json>
          tournament_id?: string | null
          updated_at?: string
          weeks?: NonNullable<Json>
        }
        Update: {
          club_id?: string
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          results?: NonNullable<Json>
          status?: string
          teams?: NonNullable<Json>
          tournament_id?: string | null
          updated_at?: string
          weeks?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "team_league_events_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_league_events_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_league_events_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_league_events_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_divisions: {
        Row: {
          created_at: string
          id: string
          label: string
          sort_order: number
          spec_key: string
          tournament_id: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label: string
          sort_order?: number
          spec_key: string
          tournament_id: string
          unit?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          sort_order?: number
          spec_key?: string
          tournament_id?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_divisions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_divisions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_divisions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_draw_versions: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          match_count: number
          note: string | null
          snapshot: NonNullable<Json>
          tournament_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          match_count?: number
          note?: string | null
          snapshot?: NonNullable<Json>
          tournament_id: string
          version: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          match_count?: number
          note?: string | null
          snapshot?: NonNullable<Json>
          tournament_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "tournament_draw_versions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_draw_versions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_draw_versions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_governance: {
        Row: {
          approval_gate: string
          association_fee_cents: number
          association_fee_pct: number
          competition_level: string
          created_at: string
          eligibility_max_age: number | null
          eligibility_min_age: number | null
          eligibility_notes: string | null
          eligibility_requires_licence: boolean
          eligibility_scope: string
          entry_fee_cents: number
          entry_source: string
          federation_fee_cents: number
          federation_fee_pct: number
          other_expenses_cents: number
          other_expenses_label: string | null
          payment_methods: string[]
          payment_required: boolean
          payment_timing: string
          refund_cutoff_date: string | null
          refund_policy: string
          registration_closes_at: string | null
          registration_mode: string
          registration_opens_at: string | null
          registration_required: boolean
          require_league_active: boolean
          require_ssa_active: boolean
          sanction_notes: string | null
          sanction_reference: string | null
          sanction_status: string
          sanctioned_at: string | null
          sanctioned_by: string | null
          sanctioning_org_id: string | null
          tournament_id: string
          updated_at: string
          withdrawal_cutoff_days: number
          withdrawals_allowed: boolean
        }
        ComputedFields: never
        Insert: {
          approval_gate?: string
          association_fee_cents?: number
          association_fee_pct?: number
          competition_level?: string
          created_at?: string
          eligibility_max_age?: number | null
          eligibility_min_age?: number | null
          eligibility_notes?: string | null
          eligibility_requires_licence?: boolean
          eligibility_scope?: string
          entry_fee_cents?: number
          entry_source?: string
          federation_fee_cents?: number
          federation_fee_pct?: number
          other_expenses_cents?: number
          other_expenses_label?: string | null
          payment_methods?: string[]
          payment_required?: boolean
          payment_timing?: string
          refund_cutoff_date?: string | null
          refund_policy?: string
          registration_closes_at?: string | null
          registration_mode?: string
          registration_opens_at?: string | null
          registration_required?: boolean
          require_league_active?: boolean
          require_ssa_active?: boolean
          sanction_notes?: string | null
          sanction_reference?: string | null
          sanction_status?: string
          sanctioned_at?: string | null
          sanctioned_by?: string | null
          sanctioning_org_id?: string | null
          tournament_id: string
          updated_at?: string
          withdrawal_cutoff_days?: number
          withdrawals_allowed?: boolean
        }
        Update: {
          approval_gate?: string
          association_fee_cents?: number
          association_fee_pct?: number
          competition_level?: string
          created_at?: string
          eligibility_max_age?: number | null
          eligibility_min_age?: number | null
          eligibility_notes?: string | null
          eligibility_requires_licence?: boolean
          eligibility_scope?: string
          entry_fee_cents?: number
          entry_source?: string
          federation_fee_cents?: number
          federation_fee_pct?: number
          other_expenses_cents?: number
          other_expenses_label?: string | null
          payment_methods?: string[]
          payment_required?: boolean
          payment_timing?: string
          refund_cutoff_date?: string | null
          refund_policy?: string
          registration_closes_at?: string | null
          registration_mode?: string
          registration_opens_at?: string | null
          registration_required?: boolean
          require_league_active?: boolean
          require_ssa_active?: boolean
          sanction_notes?: string | null
          sanction_reference?: string | null
          sanction_status?: string
          sanctioned_at?: string | null
          sanctioned_by?: string | null
          sanctioning_org_id?: string | null
          tournament_id?: string
          updated_at?: string
          withdrawal_cutoff_days?: number
          withdrawals_allowed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "tournament_governance_sanctioning_org_id_fkey"
            columns: ["sanctioning_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_governance_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: true
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_governance_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: true
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_governance_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: true
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_governance_audit: {
        Row: {
          champ_id: string
          changed_by: string | null
          club_id: string
          created_at: string
          field: string
          id: string
          new_value: string | null
          old_value: string | null
        }
        ComputedFields: never
        Insert: {
          champ_id: string
          changed_by?: string | null
          club_id: string
          created_at?: string
          field: string
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Update: {
          champ_id?: string
          changed_by?: string | null
          club_id?: string
          created_at?: string
          field?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tournament_governance_audit_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_governance_audit_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_governance_audit_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_invite_platform_sends: {
        Row: {
          champ_id: string
          id: string
          recipient_email: string
          registration_id: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          champ_id: string
          id?: string
          recipient_email: string
          registration_id: string
          sent_at?: string
        }
        Update: {
          champ_id?: string
          id?: string
          recipient_email?: string
          registration_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_invite_platform_sends_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: true
            referencedRelation: "club_champs_registrations"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_join_claims: {
        Row: {
          champ_id: string
          club_member_id: string
          created_at: string
          id: string
          note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          champ_id: string
          club_member_id: string
          created_at?: string
          id?: string
          note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id: string
        }
        Update: {
          champ_id?: string
          club_member_id?: string
          created_at?: string
          id?: string
          note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_join_claims_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_join_claims_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_join_claims_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_join_claims_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_lookup_attempts: {
        Row: {
          champ_id: string | null
          created_at: string
          id: string
          member_number: string | null
          ok: boolean
        }
        ComputedFields: never
        Insert: {
          champ_id?: string | null
          created_at?: string
          id?: string
          member_number?: string | null
          ok?: boolean
        }
        Update: {
          champ_id?: string | null
          created_at?: string
          id?: string
          member_number?: string | null
          ok?: boolean
        }
        Relationships: []
      }
      tournament_plan_versions: {
        Row: {
          applied_at: string | null
          club_id: string
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          stage_plans: NonNullable<Json>
          starting_default: Json | null
          tournament_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          club_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          stage_plans?: NonNullable<Json>
          starting_default?: Json | null
          tournament_id: string
          version: number
        }
        Update: {
          applied_at?: string | null
          club_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          stage_plans?: NonNullable<Json>
          starting_default?: Json | null
          tournament_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "tournament_plan_versions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_plan_versions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_plan_versions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_pools: {
        Row: {
          created_at: string
          id: string
          label: string
          pool_index: number
          stage_id: string
          tournament_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label: string
          pool_index: number
          stage_id: string
          tournament_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          pool_index?: number
          stage_id?: string
          tournament_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_pools_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "tournament_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_pools_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_pools_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_pools_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_rules: {
        Row: {
          affects_ranking_points: boolean
          best_of: number | null
          bye_handling: string
          created_at: string
          draw_type: string
          handicap_divider: number
          handicap_mode: string
          handicap_multiplier: number
          no_show_opponent_points: number
          no_show_player_points: number
          play_all_games: boolean
          points_per_game: number
          ranking_scope: string | null
          ranking_weight: number
          round_format: string
          scoring_mode: string
          standard_of_play: string
          tournament_id: string
          updated_at: string
          win_condition: string
        }
        ComputedFields: never
        Insert: {
          affects_ranking_points?: boolean
          best_of?: number | null
          bye_handling?: string
          created_at?: string
          draw_type?: string
          handicap_divider?: number
          handicap_mode?: string
          handicap_multiplier?: number
          no_show_opponent_points?: number
          no_show_player_points?: number
          play_all_games?: boolean
          points_per_game?: number
          ranking_scope?: string | null
          ranking_weight?: number
          round_format?: string
          scoring_mode?: string
          standard_of_play?: string
          tournament_id: string
          updated_at?: string
          win_condition?: string
        }
        Update: {
          affects_ranking_points?: boolean
          best_of?: number | null
          bye_handling?: string
          created_at?: string
          draw_type?: string
          handicap_divider?: number
          handicap_mode?: string
          handicap_multiplier?: number
          no_show_opponent_points?: number
          no_show_player_points?: number
          play_all_games?: boolean
          points_per_game?: number
          ranking_scope?: string | null
          ranking_weight?: number
          round_format?: string
          scoring_mode?: string
          standard_of_play?: string
          tournament_id?: string
          updated_at?: string
          win_condition?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_rules_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: true
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_rules_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: true
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_rules_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: true
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_snapshots: {
        Row: {
          club_id: string
          created_at: string
          data: NonNullable<Json>
          id: string
          label: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          data: NonNullable<Json>
          id?: string
          label: string
          tournament_id: string
        }
        Update: {
          club_id?: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          label?: string
          tournament_id?: string
        }
        Relationships: []
      }
      tournament_stages: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          division_id: string
          generation: string
          id: string
          kind: string
          label: string
          spec_key: string
          stage_order: number
          status: string
          tournament_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          division_id: string
          generation?: string
          id?: string
          kind: string
          label: string
          spec_key: string
          stage_order: number
          status?: string
          tournament_id: string
          updated_at?: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          division_id?: string
          generation?: string
          id?: string
          kind?: string
          label?: string
          spec_key?: string
          stage_order?: number
          status?: string
          tournament_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_stages_division_id_fkey"
            columns: ["division_id"]
            isOneToOne: false
            referencedRelation: "tournament_divisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_stages_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_stages_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_stages_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_templates: {
        Row: {
          club_id: string
          created_at: string
          created_by: string | null
          definition: NonNullable<Json>
          id: string
          name: string
          template_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          created_by?: string | null
          definition: NonNullable<Json>
          id?: string
          name: string
          template_key: string
          updated_at?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          created_by?: string | null
          definition?: NonNullable<Json>
          id?: string
          name?: string
          template_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_templates_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_venues: {
        Row: {
          club_id: string
          court_ids: number[]
          created_at: string
          host_fee_basis: string
          host_fee_cents: number
          host_fee_qty: number
          host_share_pct: number
          id: string
          is_primary: boolean
          notes: string | null
          tournament_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          court_ids?: number[]
          created_at?: string
          host_fee_basis?: string
          host_fee_cents?: number
          host_fee_qty?: number
          host_share_pct?: number
          id?: string
          is_primary?: boolean
          notes?: string | null
          tournament_id: string
          updated_at?: string
        }
        Update: {
          club_id?: string
          court_ids?: number[]
          created_at?: string
          host_fee_basis?: string
          host_fee_cents?: number
          host_fee_qty?: number
          host_share_pct?: number
          id?: string
          is_primary?: boolean
          notes?: string | null
          tournament_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_venues_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_venues_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_venues_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_venues_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_whatsapp_group_invites: {
        Row: {
          champ_id: string
          channel: string | null
          club_member_id: string | null
          created_at: string
          group_id: string
          id: string
          link_opened_at: string | null
          phone: string | null
          send_error: string | null
          sent_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          champ_id: string
          channel?: string | null
          club_member_id?: string | null
          created_at?: string
          group_id: string
          id?: string
          link_opened_at?: string | null
          phone?: string | null
          send_error?: string | null
          sent_at?: string | null
          updated_at?: string
        }
        Update: {
          champ_id?: string
          channel?: string | null
          club_member_id?: string | null
          created_at?: string
          group_id?: string
          id?: string
          link_opened_at?: string | null
          phone?: string | null
          send_error?: string | null
          sent_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_whatsapp_group_invites_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_whatsapp_group_invites_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_whatsapp_group_invites_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_whatsapp_group_invites_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_whatsapp_group_invites_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "tournament_whatsapp_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_whatsapp_groups: {
        Row: {
          announcements_only: boolean
          champ_id: string
          closed_at: string | null
          club_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          group_name: string | null
          id: string
          invite_url: string | null
          provider: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          announcements_only?: boolean
          champ_id: string
          closed_at?: string | null
          club_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          group_name?: string | null
          id?: string
          invite_url?: string | null
          provider?: string
          status?: string
          updated_at?: string
        }
        Update: {
          announcements_only?: boolean
          champ_id?: string
          closed_at?: string | null
          club_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          group_name?: string | null
          id?: string
          invite_url?: string | null
          provider?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_whatsapp_groups_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: true
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_whatsapp_groups_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: true
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_whatsapp_groups_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: true
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_whatsapp_groups_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_withdrawal_requests: {
        Row: {
          champ_id: string
          club_member_id: string
          created_at: string
          handled_at: string | null
          handled_by: string | null
          id: string
          reason: string | null
          registration_id: string | null
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          champ_id: string
          club_member_id: string
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          reason?: string | null
          registration_id?: string | null
          source?: string
          status?: string
          updated_at?: string
        }
        Update: {
          champ_id?: string
          club_member_id?: string
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          reason?: string | null
          registration_id?: string | null
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_withdrawal_requests_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_withdrawal_requests_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "md_club_champs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_withdrawal_requests_champ_id_fkey"
            columns: ["champ_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_withdrawal_requests_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_withdrawal_requests_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: false
            referencedRelation: "club_champs_registrations"
            referencedColumns: ["id"]
          },
        ]
      }
      tournaments: {
        Row: {
          allow_external_entries: boolean
          avoid_back_to_back: boolean
          beta_lifecycle: Json | null
          builder_architecture: string
          builder_spec: Json | null
          builder_spec_version: number
          champion_scope: string
          club_id: string
          competition_level: string | null
          court_ids: number[]
          court_rotation_minutes: number | null
          created_at: string
          day_schedules: NonNullable<Json>
          default_break_minutes: number
          description: string | null
          division_fees: Json | null
          division_follows: NonNullable<Json>
          division_pairing_method: NonNullable<Json>
          division_seed_source: NonNullable<Json>
          doubles_pairing_locked: boolean
          doubles_serving_method: string | null
          draft_player_ids: string[] | null
          draw_locked: boolean
          draw_locked_at: string | null
          draw_locked_by: string | null
          draw_version: number
          enable_playoffs: boolean
          end_date: string | null
          end_time: string
          entries_locked: boolean
          entry_fee_basis: string | null
          entry_fee_basis_set_at: string | null
          entry_fee_basis_set_by: string | null
          entry_fee_mixed_rule: string | null
          entry_fee_tiers: Json | null
          event_type: string
          expected_players: Json | null
          gender: string
          group_break_minutes: NonNullable<Json>
          group_durations: NonNullable<Json>
          group_labels: Json | null
          id: string
          include_visitors: boolean
          invite_audience: string
          invite_audience_club_ids: string[]
          invite_audience_include_individuals: boolean
          invite_audience_league_ids: string[]
          invite_audience_member_ids: string[]
          invite_excluded_member_ids: string[]
          invite_extra_details: string | null
          invite_include_reserves: boolean
          invite_methods: string[]
          invite_short_message: boolean
          invite_source: string
          knockout_seeds: Json | null
          knockout_seeds_at: string | null
          ladder_affects: boolean | null
          ladder_update_mode: string
          league_best_of: Json | null
          league_bye_handling: Json | null
          league_doubles_serving_methods: Json | null
          league_draw_styles: NonNullable<Json>
          league_forfeit_points: Json | null
          league_forfeit_rules: Json | null
          league_formats: Json | null
          league_genders: Json | null
          league_match_types: Json | null
          league_play_all_games: Json | null
          league_playoff_match_formats: Json | null
          league_playoff_modes: Json | null
          league_playoff_points_per_game: Json | null
          league_playoff_qualifiers: Json | null
          league_playoffs: Json | null
          league_points_per_game: Json | null
          league_scoring_modes: Json | null
          league_sections: NonNullable<Json>
          league_source_modes: NonNullable<Json>
          league_sources: NonNullable<Json>
          league_win_conditions: NonNullable<Json>
          manual_draws: Json | null
          manual_seed_divisions: Json | null
          match_duration_minutes: number
          match_type: string
          max_entrants: number | null
          max_per_league: number | null
          milestone_play_by: NonNullable<Json>
          name: string
          num_groups: number
          owner_org_id: string | null
          participating_club_ids: string[]
          partner_mode: string
          play_days: number[]
          player_info: string | null
          playoff_break_minutes: number
          playoff_date: string | null
          pool_allocation: string
          pool_durations: NonNullable<Json>
          pool_sizes: NonNullable<Json>
          result_notify_channels: string[]
          result_notify_include_forfeits: boolean
          result_notify_scope: string
          rotation_avoid_pairs: Json | null
          rotation_max_matches: number | null
          rotation_strength_mode: string | null
          round_definitions: NonNullable<Json>
          round_play_by: NonNullable<Json>
          schedule_mode: string
          scheduling_mode: string
          seed_order: Json | null
          seeding_source: string
          source_league_id: string | null
          source_league_ids: string[]
          start_date: string | null
          start_time: string
          status: string
          swiss_knockout_qualifiers: Json | null
          swiss_pairing_modes: Json | null
          swiss_pools: Json | null
          swiss_rounds: Json | null
          updated_at: string
          visitor_clubs: string[]
        }
        ComputedFields: never
        Insert: {
          allow_external_entries?: boolean
          avoid_back_to_back?: boolean
          beta_lifecycle?: Json | null
          builder_architecture?: string
          builder_spec?: Json | null
          builder_spec_version?: number
          champion_scope?: string
          club_id: string
          competition_level?: string | null
          court_ids?: number[]
          court_rotation_minutes?: number | null
          created_at?: string
          day_schedules?: NonNullable<Json>
          default_break_minutes?: number
          description?: string | null
          division_fees?: Json | null
          division_follows?: NonNullable<Json>
          division_pairing_method?: NonNullable<Json>
          division_seed_source?: NonNullable<Json>
          doubles_pairing_locked?: boolean
          doubles_serving_method?: string | null
          draft_player_ids?: string[] | null
          draw_locked?: boolean
          draw_locked_at?: string | null
          draw_locked_by?: string | null
          draw_version?: number
          enable_playoffs?: boolean
          end_date?: string | null
          end_time?: string
          entries_locked?: boolean
          entry_fee_basis?: string | null
          entry_fee_basis_set_at?: string | null
          entry_fee_basis_set_by?: string | null
          entry_fee_mixed_rule?: string | null
          entry_fee_tiers?: Json | null
          event_type?: string
          expected_players?: Json | null
          gender: string
          group_break_minutes?: NonNullable<Json>
          group_durations?: NonNullable<Json>
          group_labels?: Json | null
          id?: string
          include_visitors?: boolean
          invite_audience?: string
          invite_audience_club_ids?: string[]
          invite_audience_include_individuals?: boolean
          invite_audience_league_ids?: string[]
          invite_audience_member_ids?: string[]
          invite_excluded_member_ids?: string[]
          invite_extra_details?: string | null
          invite_include_reserves?: boolean
          invite_methods?: string[]
          invite_short_message?: boolean
          invite_source?: string
          knockout_seeds?: Json | null
          knockout_seeds_at?: string | null
          ladder_affects?: boolean | null
          ladder_update_mode?: string
          league_best_of?: Json | null
          league_bye_handling?: Json | null
          league_doubles_serving_methods?: Json | null
          league_draw_styles?: NonNullable<Json>
          league_forfeit_points?: Json | null
          league_forfeit_rules?: Json | null
          league_formats?: Json | null
          league_genders?: Json | null
          league_match_types?: Json | null
          league_play_all_games?: Json | null
          league_playoff_match_formats?: Json | null
          league_playoff_modes?: Json | null
          league_playoff_points_per_game?: Json | null
          league_playoff_qualifiers?: Json | null
          league_playoffs?: Json | null
          league_points_per_game?: Json | null
          league_scoring_modes?: Json | null
          league_sections?: NonNullable<Json>
          league_source_modes?: NonNullable<Json>
          league_sources?: NonNullable<Json>
          league_win_conditions?: NonNullable<Json>
          manual_draws?: Json | null
          manual_seed_divisions?: Json | null
          match_duration_minutes?: number
          match_type?: string
          max_entrants?: number | null
          max_per_league?: number | null
          milestone_play_by?: NonNullable<Json>
          name: string
          num_groups?: number
          owner_org_id?: string | null
          participating_club_ids?: string[]
          partner_mode?: string
          play_days?: number[]
          player_info?: string | null
          playoff_break_minutes?: number
          playoff_date?: string | null
          pool_allocation?: string
          pool_durations?: NonNullable<Json>
          pool_sizes?: NonNullable<Json>
          result_notify_channels?: string[]
          result_notify_include_forfeits?: boolean
          result_notify_scope?: string
          rotation_avoid_pairs?: Json | null
          rotation_max_matches?: number | null
          rotation_strength_mode?: string | null
          round_definitions?: NonNullable<Json>
          round_play_by?: NonNullable<Json>
          schedule_mode?: string
          scheduling_mode?: string
          seed_order?: Json | null
          seeding_source?: string
          source_league_id?: string | null
          source_league_ids?: string[]
          start_date?: string | null
          start_time?: string
          status?: string
          swiss_knockout_qualifiers?: Json | null
          swiss_pairing_modes?: Json | null
          swiss_pools?: Json | null
          swiss_rounds?: Json | null
          updated_at?: string
          visitor_clubs?: string[]
        }
        Update: {
          allow_external_entries?: boolean
          avoid_back_to_back?: boolean
          beta_lifecycle?: Json | null
          builder_architecture?: string
          builder_spec?: Json | null
          builder_spec_version?: number
          champion_scope?: string
          club_id?: string
          competition_level?: string | null
          court_ids?: number[]
          court_rotation_minutes?: number | null
          created_at?: string
          day_schedules?: NonNullable<Json>
          default_break_minutes?: number
          description?: string | null
          division_fees?: Json | null
          division_follows?: NonNullable<Json>
          division_pairing_method?: NonNullable<Json>
          division_seed_source?: NonNullable<Json>
          doubles_pairing_locked?: boolean
          doubles_serving_method?: string | null
          draft_player_ids?: string[] | null
          draw_locked?: boolean
          draw_locked_at?: string | null
          draw_locked_by?: string | null
          draw_version?: number
          enable_playoffs?: boolean
          end_date?: string | null
          end_time?: string
          entries_locked?: boolean
          entry_fee_basis?: string | null
          entry_fee_basis_set_at?: string | null
          entry_fee_basis_set_by?: string | null
          entry_fee_mixed_rule?: string | null
          entry_fee_tiers?: Json | null
          event_type?: string
          expected_players?: Json | null
          gender?: string
          group_break_minutes?: NonNullable<Json>
          group_durations?: NonNullable<Json>
          group_labels?: Json | null
          id?: string
          include_visitors?: boolean
          invite_audience?: string
          invite_audience_club_ids?: string[]
          invite_audience_include_individuals?: boolean
          invite_audience_league_ids?: string[]
          invite_audience_member_ids?: string[]
          invite_excluded_member_ids?: string[]
          invite_extra_details?: string | null
          invite_include_reserves?: boolean
          invite_methods?: string[]
          invite_short_message?: boolean
          invite_source?: string
          knockout_seeds?: Json | null
          knockout_seeds_at?: string | null
          ladder_affects?: boolean | null
          ladder_update_mode?: string
          league_best_of?: Json | null
          league_bye_handling?: Json | null
          league_doubles_serving_methods?: Json | null
          league_draw_styles?: NonNullable<Json>
          league_forfeit_points?: Json | null
          league_forfeit_rules?: Json | null
          league_formats?: Json | null
          league_genders?: Json | null
          league_match_types?: Json | null
          league_play_all_games?: Json | null
          league_playoff_match_formats?: Json | null
          league_playoff_modes?: Json | null
          league_playoff_points_per_game?: Json | null
          league_playoff_qualifiers?: Json | null
          league_playoffs?: Json | null
          league_points_per_game?: Json | null
          league_scoring_modes?: Json | null
          league_sections?: NonNullable<Json>
          league_source_modes?: NonNullable<Json>
          league_sources?: NonNullable<Json>
          league_win_conditions?: NonNullable<Json>
          manual_draws?: Json | null
          manual_seed_divisions?: Json | null
          match_duration_minutes?: number
          match_type?: string
          max_entrants?: number | null
          max_per_league?: number | null
          milestone_play_by?: NonNullable<Json>
          name?: string
          num_groups?: number
          owner_org_id?: string | null
          participating_club_ids?: string[]
          partner_mode?: string
          play_days?: number[]
          player_info?: string | null
          playoff_break_minutes?: number
          playoff_date?: string | null
          pool_allocation?: string
          pool_durations?: NonNullable<Json>
          pool_sizes?: NonNullable<Json>
          result_notify_channels?: string[]
          result_notify_include_forfeits?: boolean
          result_notify_scope?: string
          rotation_avoid_pairs?: Json | null
          rotation_max_matches?: number | null
          rotation_strength_mode?: string | null
          round_definitions?: NonNullable<Json>
          round_play_by?: NonNullable<Json>
          schedule_mode?: string
          scheduling_mode?: string
          seed_order?: Json | null
          seeding_source?: string
          source_league_id?: string | null
          source_league_ids?: string[]
          start_date?: string | null
          start_time?: string
          status?: string
          swiss_knockout_qualifiers?: Json | null
          swiss_pairing_modes?: Json | null
          swiss_pools?: Json | null
          swiss_rounds?: Json | null
          updated_at?: string
          visitor_clubs?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "club_champs_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_source_league_id_fkey"
            columns: ["source_league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_owner_org_id_fkey"
            columns: ["owner_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_badges: {
        Row: {
          badge_id: string
          earned_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          badge_id: string
          earned_at?: string
          id?: string
          user_id: string
        }
        Update: {
          badge_id?: string
          earned_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_badges_badge_id_fkey"
            columns: ["badge_id"]
            isOneToOne: false
            referencedRelation: "badge_definitions"
            referencedColumns: ["id"]
          },
        ]
      }
      user_menu_preferences: {
        Row: {
          club_id: string
          id: string
          item_order: NonNullable<Json>
          menu_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id?: string
          id?: string
          item_order?: NonNullable<Json>
          menu_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          club_id?: string
          id?: string
          item_order?: NonNullable<Json>
          menu_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_streaks: {
        Row: {
          best_play_streak: number
          best_win_streak: number
          current_play_streak: number
          current_win_streak: number
          id: string
          last_match_date: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          best_play_streak?: number
          best_win_streak?: number
          current_play_streak?: number
          current_win_streak?: number
          id?: string
          last_match_date?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          best_play_streak?: number
          best_win_streak?: number
          current_play_streak?: number
          current_win_streak?: number
          id?: string
          last_match_date?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      visitor_fee_prepayments: {
        Row: {
          amount: number
          booking_date: string | null
          booking_id: string
          club_id: string
          club_member_id: string
          court_id: number | null
          created_at: string
          guest_name: string | null
          id: string
          paid_at: string | null
          payment_reference: string | null
          start_time: string | null
          status: string
          stitch_session_id: string | null
          updated_at: string
          used_at: string | null
          used_booking_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          booking_date?: string | null
          booking_id: string
          club_id: string
          club_member_id: string
          court_id?: number | null
          created_at?: string
          guest_name?: string | null
          id?: string
          paid_at?: string | null
          payment_reference?: string | null
          start_time?: string | null
          status?: string
          stitch_session_id?: string | null
          updated_at?: string
          used_at?: string | null
          used_booking_id?: string | null
          user_id?: string | null
        }
        Update: {
          amount?: number
          booking_date?: string | null
          booking_id?: string
          club_id?: string
          club_member_id?: string
          court_id?: number | null
          created_at?: string
          guest_name?: string | null
          id?: string
          paid_at?: string | null
          payment_reference?: string | null
          start_time?: string | null
          status?: string
          stitch_session_id?: string | null
          updated_at?: string
          used_at?: string | null
          used_booking_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "visitor_fee_prepayments_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visitor_fee_prepayments_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_interactions: {
        Row: {
          club_id: string
          created_at: string
          expires_at: string
          id: string
          kind: string
          member_id: string | null
          phone: string
          prompt: string | null
          responded_at: string | null
          response: string | null
          status: string
          target_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          expires_at?: string
          id?: string
          kind: string
          member_id?: string | null
          phone: string
          prompt?: string | null
          responded_at?: string | null
          response?: string | null
          status?: string
          target_id?: string | null
          updated_at?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          kind?: string
          member_id?: string | null
          phone?: string
          prompt?: string | null
          responded_at?: string | null
          response?: string | null
          status?: string
          target_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_interactions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_interactions_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_send_log: {
        Row: {
          billable: boolean
          body: string | null
          category: string
          club_id: string | null
          created_at: string
          direction: string
          error: string | null
          from_phone: string | null
          id: string
          invoice_id: string | null
          kind: string
          member_id: string | null
          payload: Json | null
          platform_invoice_id: string | null
          provider_sid: string | null
          sent_by: string | null
          status: string
          to_phone: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          billable?: boolean
          body?: string | null
          category?: string
          club_id?: string | null
          created_at?: string
          direction?: string
          error?: string | null
          from_phone?: string | null
          id?: string
          invoice_id?: string | null
          kind?: string
          member_id?: string | null
          payload?: Json | null
          platform_invoice_id?: string | null
          provider_sid?: string | null
          sent_by?: string | null
          status?: string
          to_phone: string
          unit_cost?: number
        }
        Update: {
          billable?: boolean
          body?: string | null
          category?: string
          club_id?: string | null
          created_at?: string
          direction?: string
          error?: string | null
          from_phone?: string | null
          id?: string
          invoice_id?: string | null
          kind?: string
          member_id?: string | null
          payload?: Json | null
          platform_invoice_id?: string | null
          provider_sid?: string | null
          sent_by?: string | null
          status?: string
          to_phone?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_send_log_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_send_log_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_send_log_platform_invoice_id_fkey"
            columns: ["platform_invoice_id"]
            isOneToOne: false
            referencedRelation: "platform_subscription_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_templates: {
        Row: {
          approval_error: string | null
          approval_status: string
          body: string
          category: string
          content_sid: string | null
          created_at: string
          description: string | null
          friendly_name: string
          id: string
          key: string
          language: string
          last_synced_at: string | null
          quick_replies: NonNullable<Json>
          updated_at: string
          url_button: NonNullable<Json>
          variables: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          approval_error?: string | null
          approval_status?: string
          body: string
          category?: string
          content_sid?: string | null
          created_at?: string
          description?: string | null
          friendly_name: string
          id?: string
          key: string
          language?: string
          last_synced_at?: string | null
          quick_replies?: NonNullable<Json>
          updated_at?: string
          url_button?: NonNullable<Json>
          variables?: NonNullable<Json>
        }
        Update: {
          approval_error?: string | null
          approval_status?: string
          body?: string
          category?: string
          content_sid?: string | null
          created_at?: string
          description?: string | null
          friendly_name?: string
          id?: string
          key?: string
          language?: string
          last_synced_at?: string | null
          quick_replies?: NonNullable<Json>
          updated_at?: string
          url_button?: NonNullable<Json>
          variables?: NonNullable<Json>
        }
        Relationships: []
      }
      xp_events: {
        Row: {
          amount: number
          created_at: string
          id: string
          reason: string
          reference_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          reason: string
          reference_id?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          reason?: string
          reference_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      yoco_payment_sessions: {
        Row: {
          amount: number
          bar_tab_entry_ids: string[]
          champ_registration_id: string | null
          club_id: string
          club_member_id: string
          completed_at: string | null
          created_at: string
          description: string | null
          fee_ids: string[]
          id: string
          is_test: boolean
          purpose: string
          status: string
          updated_at: string
          user_id: string | null
          yoco_checkout_id: string | null
          yoco_redirect_url: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          bar_tab_entry_ids?: string[]
          champ_registration_id?: string | null
          club_id: string
          club_member_id: string
          completed_at?: string | null
          created_at?: string
          description?: string | null
          fee_ids?: string[]
          id?: string
          is_test?: boolean
          purpose: string
          status?: string
          updated_at?: string
          user_id?: string | null
          yoco_checkout_id?: string | null
          yoco_redirect_url?: string | null
        }
        Update: {
          amount?: number
          bar_tab_entry_ids?: string[]
          champ_registration_id?: string | null
          club_id?: string
          club_member_id?: string
          completed_at?: string | null
          created_at?: string
          description?: string | null
          fee_ids?: string[]
          id?: string
          is_test?: boolean
          purpose?: string
          status?: string
          updated_at?: string
          user_id?: string | null
          yoco_checkout_id?: string | null
          yoco_redirect_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "yoco_payment_sessions_champ_registration_id_fkey"
            columns: ["champ_registration_id"]
            isOneToOne: false
            referencedRelation: "club_champs_registrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yoco_payment_sessions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      association_member_affiliations_v: {
        Row: {
          active: boolean | null
          affiliation_id: string | null
          association_tenant_id: string | null
          club_id: string | null
          club_member_id: string | null
          club_name: string | null
          club_subdomain: string | null
          gender: string | null
          joined_at: string | null
          league_association_id: string | null
          league_association_number: string | null
          league_fee_annual: number | null
          league_name: string | null
          member_email: string | null
          member_name: string | null
          members_pay_directly: boolean | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "club_members_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_associations_tenant_association_id_fkey"
            columns: ["association_tenant_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_association_affiliations_club_member_id_fkey"
            columns: ["club_member_id"]
            isOneToOne: false
            referencedRelation: "club_members"
            referencedColumns: ["id"]
          },
        ]
      }
      bar_staff_tip_earnings: {
        Row: {
          amount: number | null
          club_id: string | null
          created_at: string | null
          earned_at: string | null
          id: string | null
          staff_id: string | null
          staff_name: string | null
          status: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      club_access_public: {
        Row: {
          access_control_type: string | null
          ble_fallback_enabled: boolean | null
          club_id: string | null
          shelly_door_ble_mac: string | null
          shelly_door_channel: number | null
          shelly_door_pulse_ms: number | null
        }
        ComputedFields: never
        Insert: {
          access_control_type?: string | null
          ble_fallback_enabled?: boolean | null
          club_id?: string | null
          shelly_door_ble_mac?: string | null
          shelly_door_channel?: number | null
          shelly_door_pulse_ms?: number | null
        }
        Update: {
          access_control_type?: string | null
          ble_fallback_enabled?: boolean | null
          club_id?: string | null
          shelly_door_ble_mac?: string | null
          shelly_door_channel?: number | null
          shelly_door_pulse_ms?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "club_secrets_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_champs: {
        Row: {
          affects_ranking_points: boolean | null
          approval_gate: string | null
          association_fee_cents: number | null
          avoid_back_to_back: boolean | null
          best_of: number | null
          bye_handling: string | null
          champion_scope: string | null
          club_id: string | null
          competition_level: string | null
          court_ids: number[] | null
          court_rotation_minutes: number | null
          created_at: string | null
          day_schedules: Json | null
          default_break_minutes: number | null
          description: string | null
          division_follows: Json | null
          division_pairing_method: Json | null
          division_seed_source: Json | null
          draw_type: string | null
          eligibility_max_age: number | null
          eligibility_min_age: number | null
          eligibility_notes: string | null
          eligibility_requires_licence: boolean | null
          eligibility_scope: string | null
          enable_playoffs: boolean | null
          end_date: string | null
          end_time: string | null
          entries_locked: boolean | null
          entry_fee_cents: number | null
          entry_source: string | null
          expected_players: Json | null
          federation_fee_cents: number | null
          gender: string | null
          group_break_minutes: Json | null
          group_durations: Json | null
          group_labels: Json | null
          handicap_divider: number | null
          handicap_mode: string | null
          handicap_multiplier: number | null
          id: string | null
          include_visitors: boolean | null
          invite_audience: string | null
          invite_audience_club_ids: string[] | null
          invite_audience_include_individuals: boolean | null
          invite_audience_league_ids: string[] | null
          invite_audience_member_ids: string[] | null
          invite_excluded_member_ids: string[] | null
          invite_extra_details: string | null
          invite_include_reserves: boolean | null
          invite_methods: string[] | null
          invite_short_message: boolean | null
          invite_source: string | null
          knockout_seeds: Json | null
          knockout_seeds_at: string | null
          ladder_affects: boolean | null
          league_draw_styles: Json | null
          league_formats: Json | null
          league_playoff_modes: Json | null
          league_playoff_points_per_game: Json | null
          league_playoff_qualifiers: Json | null
          league_sections: Json | null
          league_win_conditions: Json | null
          match_duration_minutes: number | null
          match_type: string | null
          milestone_play_by: Json | null
          name: string | null
          no_show_opponent_points: number | null
          no_show_player_points: number | null
          num_groups: number | null
          owner_org_id: string | null
          partner_mode: string | null
          payment_methods: string[] | null
          payment_required: boolean | null
          payment_timing: string | null
          play_all_games: boolean | null
          play_days: number[] | null
          playoff_break_minutes: number | null
          playoff_date: string | null
          points_per_game: number | null
          pool_allocation: string | null
          pool_durations: Json | null
          pool_sizes: Json | null
          ranking_scope: string | null
          ranking_weight: number | null
          refund_cutoff_date: string | null
          refund_policy: string | null
          registration_closes_at: string | null
          registration_mode: string | null
          registration_opens_at: string | null
          registration_required: boolean | null
          result_notify_channels: string[] | null
          result_notify_include_forfeits: boolean | null
          result_notify_scope: string | null
          rotation_avoid_pairs: Json | null
          rotation_max_matches: number | null
          rotation_strength_mode: string | null
          round_definitions: Json | null
          round_format: string | null
          round_play_by: Json | null
          sanction_notes: string | null
          sanction_reference: string | null
          sanction_status: string | null
          sanctioned_at: string | null
          sanctioned_by: string | null
          sanctioning_org_id: string | null
          schedule_mode: string | null
          scheduling_mode: string | null
          scoring_mode: string | null
          source_league_id: string | null
          source_league_ids: string[] | null
          standard_of_play: string | null
          start_date: string | null
          start_time: string | null
          status: string | null
          swiss_knockout_qualifiers: Json | null
          swiss_pairing_modes: Json | null
          swiss_pools: Json | null
          swiss_rounds: Json | null
          updated_at: string | null
          visitor_clubs: string[] | null
          win_condition: string | null
          withdrawal_cutoff_days: number | null
          withdrawals_allowed: boolean | null
        }
        ComputedFields: never
        Insert: {
          affects_ranking_points?: boolean | null
          approval_gate?: string | null
          association_fee_cents?: number | null
          avoid_back_to_back?: boolean | null
          best_of?: number | null
          bye_handling?: string | null
          champion_scope?: string | null
          club_id?: string | null
          competition_level?: string | null
          court_ids?: number[] | null
          court_rotation_minutes?: number | null
          created_at?: string | null
          day_schedules?: Json | null
          default_break_minutes?: number | null
          description?: string | null
          division_follows?: Json | null
          division_pairing_method?: Json | null
          division_seed_source?: Json | null
          draw_type?: string | null
          eligibility_max_age?: number | null
          eligibility_min_age?: number | null
          eligibility_notes?: string | null
          eligibility_requires_licence?: boolean | null
          eligibility_scope?: string | null
          enable_playoffs?: boolean | null
          end_date?: string | null
          end_time?: string | null
          entries_locked?: boolean | null
          entry_fee_cents?: number | null
          entry_source?: string | null
          expected_players?: Json | null
          federation_fee_cents?: number | null
          gender?: string | null
          group_break_minutes?: Json | null
          group_durations?: Json | null
          group_labels?: Json | null
          handicap_divider?: number | null
          handicap_mode?: string | null
          handicap_multiplier?: number | null
          id?: string | null
          include_visitors?: boolean | null
          invite_audience?: string | null
          invite_audience_club_ids?: string[] | null
          invite_audience_include_individuals?: boolean | null
          invite_audience_league_ids?: string[] | null
          invite_audience_member_ids?: string[] | null
          invite_excluded_member_ids?: string[] | null
          invite_extra_details?: string | null
          invite_include_reserves?: boolean | null
          invite_methods?: string[] | null
          invite_short_message?: boolean | null
          invite_source?: string | null
          knockout_seeds?: Json | null
          knockout_seeds_at?: string | null
          ladder_affects?: boolean | null
          league_draw_styles?: Json | null
          league_formats?: Json | null
          league_playoff_modes?: Json | null
          league_playoff_points_per_game?: Json | null
          league_playoff_qualifiers?: Json | null
          league_sections?: Json | null
          league_win_conditions?: Json | null
          match_duration_minutes?: number | null
          match_type?: string | null
          milestone_play_by?: Json | null
          name?: string | null
          no_show_opponent_points?: number | null
          no_show_player_points?: number | null
          num_groups?: number | null
          owner_org_id?: string | null
          partner_mode?: string | null
          payment_methods?: string[] | null
          payment_required?: boolean | null
          payment_timing?: string | null
          play_all_games?: boolean | null
          play_days?: number[] | null
          playoff_break_minutes?: number | null
          playoff_date?: string | null
          points_per_game?: number | null
          pool_allocation?: string | null
          pool_durations?: Json | null
          pool_sizes?: Json | null
          ranking_scope?: string | null
          ranking_weight?: number | null
          refund_cutoff_date?: string | null
          refund_policy?: string | null
          registration_closes_at?: string | null
          registration_mode?: string | null
          registration_opens_at?: string | null
          registration_required?: boolean | null
          result_notify_channels?: string[] | null
          result_notify_include_forfeits?: boolean | null
          result_notify_scope?: string | null
          rotation_avoid_pairs?: Json | null
          rotation_max_matches?: number | null
          rotation_strength_mode?: string | null
          round_definitions?: Json | null
          round_format?: string | null
          round_play_by?: Json | null
          sanction_notes?: string | null
          sanction_reference?: string | null
          sanction_status?: string | null
          sanctioned_at?: string | null
          sanctioned_by?: string | null
          sanctioning_org_id?: string | null
          schedule_mode?: string | null
          scheduling_mode?: string | null
          scoring_mode?: string | null
          source_league_id?: string | null
          source_league_ids?: string[] | null
          standard_of_play?: string | null
          start_date?: string | null
          start_time?: string | null
          status?: string | null
          swiss_knockout_qualifiers?: Json | null
          swiss_pairing_modes?: Json | null
          swiss_pools?: Json | null
          swiss_rounds?: Json | null
          updated_at?: string | null
          visitor_clubs?: string[] | null
          win_condition?: string | null
          withdrawal_cutoff_days?: number | null
          withdrawals_allowed?: boolean | null
        }
        Update: {
          affects_ranking_points?: boolean | null
          approval_gate?: string | null
          association_fee_cents?: number | null
          avoid_back_to_back?: boolean | null
          best_of?: number | null
          bye_handling?: string | null
          champion_scope?: string | null
          club_id?: string | null
          competition_level?: string | null
          court_ids?: number[] | null
          court_rotation_minutes?: number | null
          created_at?: string | null
          day_schedules?: Json | null
          default_break_minutes?: number | null
          description?: string | null
          division_follows?: Json | null
          division_pairing_method?: Json | null
          division_seed_source?: Json | null
          draw_type?: string | null
          eligibility_max_age?: number | null
          eligibility_min_age?: number | null
          eligibility_notes?: string | null
          eligibility_requires_licence?: boolean | null
          eligibility_scope?: string | null
          enable_playoffs?: boolean | null
          end_date?: string | null
          end_time?: string | null
          entries_locked?: boolean | null
          entry_fee_cents?: number | null
          entry_source?: string | null
          expected_players?: Json | null
          federation_fee_cents?: number | null
          gender?: string | null
          group_break_minutes?: Json | null
          group_durations?: Json | null
          group_labels?: Json | null
          handicap_divider?: number | null
          handicap_mode?: string | null
          handicap_multiplier?: number | null
          id?: string | null
          include_visitors?: boolean | null
          invite_audience?: string | null
          invite_audience_club_ids?: string[] | null
          invite_audience_include_individuals?: boolean | null
          invite_audience_league_ids?: string[] | null
          invite_audience_member_ids?: string[] | null
          invite_excluded_member_ids?: string[] | null
          invite_extra_details?: string | null
          invite_include_reserves?: boolean | null
          invite_methods?: string[] | null
          invite_short_message?: boolean | null
          invite_source?: string | null
          knockout_seeds?: Json | null
          knockout_seeds_at?: string | null
          ladder_affects?: boolean | null
          league_draw_styles?: Json | null
          league_formats?: Json | null
          league_playoff_modes?: Json | null
          league_playoff_points_per_game?: Json | null
          league_playoff_qualifiers?: Json | null
          league_sections?: Json | null
          league_win_conditions?: Json | null
          match_duration_minutes?: number | null
          match_type?: string | null
          milestone_play_by?: Json | null
          name?: string | null
          no_show_opponent_points?: number | null
          no_show_player_points?: number | null
          num_groups?: number | null
          owner_org_id?: string | null
          partner_mode?: string | null
          payment_methods?: string[] | null
          payment_required?: boolean | null
          payment_timing?: string | null
          play_all_games?: boolean | null
          play_days?: number[] | null
          playoff_break_minutes?: number | null
          playoff_date?: string | null
          points_per_game?: number | null
          pool_allocation?: string | null
          pool_durations?: Json | null
          pool_sizes?: Json | null
          ranking_scope?: string | null
          ranking_weight?: number | null
          refund_cutoff_date?: string | null
          refund_policy?: string | null
          registration_closes_at?: string | null
          registration_mode?: string | null
          registration_opens_at?: string | null
          registration_required?: boolean | null
          result_notify_channels?: string[] | null
          result_notify_include_forfeits?: boolean | null
          result_notify_scope?: string | null
          rotation_avoid_pairs?: Json | null
          rotation_max_matches?: number | null
          rotation_strength_mode?: string | null
          round_definitions?: Json | null
          round_format?: string | null
          round_play_by?: Json | null
          sanction_notes?: string | null
          sanction_reference?: string | null
          sanction_status?: string | null
          sanctioned_at?: string | null
          sanctioned_by?: string | null
          sanctioning_org_id?: string | null
          schedule_mode?: string | null
          scheduling_mode?: string | null
          scoring_mode?: string | null
          source_league_id?: string | null
          source_league_ids?: string[] | null
          standard_of_play?: string | null
          start_date?: string | null
          start_time?: string | null
          status?: string | null
          swiss_knockout_qualifiers?: Json | null
          swiss_pairing_modes?: Json | null
          swiss_pools?: Json | null
          swiss_rounds?: Json | null
          updated_at?: string | null
          visitor_clubs?: string[] | null
          win_condition?: string | null
          withdrawal_cutoff_days?: number | null
          withdrawals_allowed?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "club_champs_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_source_league_id_fkey"
            columns: ["source_league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_governance_sanctioning_org_id_fkey"
            columns: ["sanctioning_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_owner_org_id_fkey"
            columns: ["owner_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      md_club_champs: {
        Row: {
          affects_ranking_points: boolean | null
          approval_gate: string | null
          association_fee_cents: number | null
          avoid_back_to_back: boolean | null
          best_of: number | null
          bye_handling: string | null
          champion_scope: string | null
          club_id: string | null
          competition_level: string | null
          court_ids: number[] | null
          court_rotation_minutes: number | null
          created_at: string | null
          day_schedules: Json | null
          default_break_minutes: number | null
          description: string | null
          division_follows: Json | null
          division_pairing_method: Json | null
          division_seed_source: Json | null
          draw_type: string | null
          eligibility_max_age: number | null
          eligibility_min_age: number | null
          eligibility_notes: string | null
          eligibility_requires_licence: boolean | null
          eligibility_scope: string | null
          enable_playoffs: boolean | null
          end_date: string | null
          end_time: string | null
          entries_locked: boolean | null
          entry_fee_cents: number | null
          entry_source: string | null
          expected_players: Json | null
          federation_fee_cents: number | null
          gender: string | null
          group_break_minutes: Json | null
          group_durations: Json | null
          group_labels: Json | null
          handicap_divider: number | null
          handicap_mode: string | null
          handicap_multiplier: number | null
          id: string | null
          include_visitors: boolean | null
          invite_audience: string | null
          invite_audience_club_ids: string[] | null
          invite_audience_include_individuals: boolean | null
          invite_audience_league_ids: string[] | null
          invite_audience_member_ids: string[] | null
          invite_excluded_member_ids: string[] | null
          invite_extra_details: string | null
          invite_include_reserves: boolean | null
          invite_methods: string[] | null
          invite_short_message: boolean | null
          invite_source: string | null
          knockout_seeds: Json | null
          knockout_seeds_at: string | null
          ladder_affects: boolean | null
          league_draw_styles: Json | null
          league_formats: Json | null
          league_playoff_modes: Json | null
          league_playoff_qualifiers: Json | null
          league_sections: Json | null
          league_win_conditions: Json | null
          match_duration_minutes: number | null
          match_type: string | null
          milestone_play_by: Json | null
          name: string | null
          no_show_opponent_points: number | null
          no_show_player_points: number | null
          num_groups: number | null
          owner_org_id: string | null
          partner_mode: string | null
          payment_methods: string[] | null
          payment_required: boolean | null
          payment_timing: string | null
          play_all_games: boolean | null
          play_days: number[] | null
          playoff_break_minutes: number | null
          playoff_date: string | null
          points_per_game: number | null
          pool_allocation: string | null
          pool_durations: Json | null
          pool_sizes: Json | null
          ranking_scope: string | null
          ranking_weight: number | null
          refund_cutoff_date: string | null
          refund_policy: string | null
          registration_closes_at: string | null
          registration_mode: string | null
          registration_opens_at: string | null
          registration_required: boolean | null
          result_notify_channels: string[] | null
          result_notify_include_forfeits: boolean | null
          result_notify_scope: string | null
          rotation_avoid_pairs: Json | null
          rotation_max_matches: number | null
          rotation_strength_mode: string | null
          round_definitions: Json | null
          round_format: string | null
          round_play_by: Json | null
          sanction_notes: string | null
          sanction_reference: string | null
          sanction_status: string | null
          sanctioned_at: string | null
          sanctioned_by: string | null
          sanctioning_org_id: string | null
          schedule_mode: string | null
          scheduling_mode: string | null
          scoring_mode: string | null
          source_league_id: string | null
          source_league_ids: string[] | null
          standard_of_play: string | null
          start_date: string | null
          start_time: string | null
          status: string | null
          swiss_knockout_qualifiers: Json | null
          swiss_pairing_modes: Json | null
          swiss_pools: Json | null
          swiss_rounds: Json | null
          updated_at: string | null
          visitor_clubs: string[] | null
          win_condition: string | null
          withdrawal_cutoff_days: number | null
          withdrawals_allowed: boolean | null
        }
        ComputedFields: never
        Insert: {
          affects_ranking_points?: never
          approval_gate?: never
          association_fee_cents?: never
          avoid_back_to_back?: never
          best_of?: never
          bye_handling?: never
          champion_scope?: never
          club_id?: never
          competition_level?: never
          court_ids?: never
          court_rotation_minutes?: never
          created_at?: never
          day_schedules?: never
          default_break_minutes?: never
          description?: never
          division_follows?: never
          division_pairing_method?: never
          division_seed_source?: never
          draw_type?: never
          eligibility_max_age?: never
          eligibility_min_age?: never
          eligibility_notes?: never
          eligibility_requires_licence?: never
          eligibility_scope?: never
          enable_playoffs?: never
          end_date?: never
          end_time?: never
          entries_locked?: never
          entry_fee_cents?: never
          entry_source?: never
          expected_players?: never
          federation_fee_cents?: never
          gender?: never
          group_break_minutes?: never
          group_durations?: never
          group_labels?: never
          handicap_divider?: never
          handicap_mode?: never
          handicap_multiplier?: never
          id?: never
          include_visitors?: never
          invite_audience?: never
          invite_audience_club_ids?: never
          invite_audience_include_individuals?: never
          invite_audience_league_ids?: never
          invite_audience_member_ids?: never
          invite_excluded_member_ids?: never
          invite_extra_details?: never
          invite_include_reserves?: never
          invite_methods?: never
          invite_short_message?: never
          invite_source?: never
          knockout_seeds?: never
          knockout_seeds_at?: never
          ladder_affects?: never
          league_draw_styles?: never
          league_formats?: never
          league_playoff_modes?: never
          league_playoff_qualifiers?: never
          league_sections?: never
          league_win_conditions?: never
          match_duration_minutes?: never
          match_type?: never
          milestone_play_by?: never
          name?: never
          no_show_opponent_points?: never
          no_show_player_points?: never
          num_groups?: never
          owner_org_id?: never
          partner_mode?: never
          payment_methods?: never
          payment_required?: never
          payment_timing?: never
          play_all_games?: never
          play_days?: never
          playoff_break_minutes?: never
          playoff_date?: never
          points_per_game?: never
          pool_allocation?: never
          pool_durations?: never
          pool_sizes?: never
          ranking_scope?: never
          ranking_weight?: never
          refund_cutoff_date?: never
          refund_policy?: never
          registration_closes_at?: never
          registration_mode?: never
          registration_opens_at?: never
          registration_required?: never
          result_notify_channels?: never
          result_notify_include_forfeits?: never
          result_notify_scope?: never
          rotation_avoid_pairs?: never
          rotation_max_matches?: never
          rotation_strength_mode?: never
          round_definitions?: never
          round_format?: never
          round_play_by?: never
          sanction_notes?: never
          sanction_reference?: never
          sanction_status?: never
          sanctioned_at?: never
          sanctioned_by?: never
          sanctioning_org_id?: never
          schedule_mode?: never
          scheduling_mode?: never
          scoring_mode?: never
          source_league_id?: never
          source_league_ids?: never
          standard_of_play?: never
          start_date?: never
          start_time?: never
          status?: never
          swiss_knockout_qualifiers?: never
          swiss_pairing_modes?: never
          swiss_pools?: never
          swiss_rounds?: never
          updated_at?: never
          visitor_clubs?: never
          win_condition?: never
          withdrawal_cutoff_days?: never
          withdrawals_allowed?: never
        }
        Update: {
          affects_ranking_points?: never
          approval_gate?: never
          association_fee_cents?: never
          avoid_back_to_back?: never
          best_of?: never
          bye_handling?: never
          champion_scope?: never
          club_id?: never
          competition_level?: never
          court_ids?: never
          court_rotation_minutes?: never
          created_at?: never
          day_schedules?: never
          default_break_minutes?: never
          description?: never
          division_follows?: never
          division_pairing_method?: never
          division_seed_source?: never
          draw_type?: never
          eligibility_max_age?: never
          eligibility_min_age?: never
          eligibility_notes?: never
          eligibility_requires_licence?: never
          eligibility_scope?: never
          enable_playoffs?: never
          end_date?: never
          end_time?: never
          entries_locked?: never
          entry_fee_cents?: never
          entry_source?: never
          expected_players?: never
          federation_fee_cents?: never
          gender?: never
          group_break_minutes?: never
          group_durations?: never
          group_labels?: never
          handicap_divider?: never
          handicap_mode?: never
          handicap_multiplier?: never
          id?: never
          include_visitors?: never
          invite_audience?: never
          invite_audience_club_ids?: never
          invite_audience_include_individuals?: never
          invite_audience_league_ids?: never
          invite_audience_member_ids?: never
          invite_excluded_member_ids?: never
          invite_extra_details?: never
          invite_include_reserves?: never
          invite_methods?: never
          invite_short_message?: never
          invite_source?: never
          knockout_seeds?: never
          knockout_seeds_at?: never
          ladder_affects?: never
          league_draw_styles?: never
          league_formats?: never
          league_playoff_modes?: never
          league_playoff_qualifiers?: never
          league_sections?: never
          league_win_conditions?: never
          match_duration_minutes?: never
          match_type?: never
          milestone_play_by?: never
          name?: never
          no_show_opponent_points?: never
          no_show_player_points?: never
          num_groups?: never
          owner_org_id?: never
          partner_mode?: never
          payment_methods?: never
          payment_required?: never
          payment_timing?: never
          play_all_games?: never
          play_days?: never
          playoff_break_minutes?: never
          playoff_date?: never
          points_per_game?: never
          pool_allocation?: never
          pool_durations?: never
          pool_sizes?: never
          ranking_scope?: never
          ranking_weight?: never
          refund_cutoff_date?: never
          refund_policy?: never
          registration_closes_at?: never
          registration_mode?: never
          registration_opens_at?: never
          registration_required?: never
          result_notify_channels?: never
          result_notify_include_forfeits?: never
          result_notify_scope?: never
          rotation_avoid_pairs?: never
          rotation_max_matches?: never
          rotation_strength_mode?: never
          round_definitions?: never
          round_format?: never
          round_play_by?: never
          sanction_notes?: never
          sanction_reference?: never
          sanction_status?: never
          sanctioned_at?: never
          sanctioned_by?: never
          sanctioning_org_id?: never
          schedule_mode?: never
          scheduling_mode?: never
          scoring_mode?: never
          source_league_id?: never
          source_league_ids?: never
          standard_of_play?: never
          start_date?: never
          start_time?: never
          status?: never
          swiss_knockout_qualifiers?: never
          swiss_pairing_modes?: never
          swiss_pools?: never
          swiss_rounds?: never
          updated_at?: never
          visitor_clubs?: never
          win_condition?: never
          withdrawal_cutoff_days?: never
          withdrawals_allowed?: never
        }
        Relationships: [
          {
            foreignKeyName: "club_champs_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_champs_source_league_id_fkey"
            columns: ["source_league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_governance_sanctioning_org_id_fkey"
            columns: ["sanctioning_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_owner_org_id_fkey"
            columns: ["owner_org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      people_directory: {
        Row: {
          age: number | null
          age_group: string | null
          association_name: string | null
          club_link_count: number | null
          full_name: string | null
          gender: string | null
          id: string | null
          membership_status: string | null
          national_player_number: string | null
          nationality: string | null
          primary_club_id: string | null
          primary_club_name: string | null
          quality_flags: string[] | null
          status: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "club_members_club_id_fkey"
            columns: ["primary_club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      v_ledger_reconciliation: {
        Row: {
          club_id: string | null
          club_member_id: string | null
          fee_payment_id: string | null
          gl_amount: number | null
          invoice_number: string | null
          status: string | null
          sub_amount: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      _agm_age_from_sa_id: { Args: { _id: string }; Returns: number }
      _agm_ballot_admin: {
        Args: { _ballot: string; _draft_only: boolean }
        Returns: boolean
      }
      _agm_effective_voter: { Args: { p_token: string }; Returns: string }
      _agm_finalize_nominations: {
        Args: { _ballot: string }
        Returns: undefined
      }
      _agm_nominator: {
        Args: { _token: string }
        Returns: {
          ballot_id: string
          club_member_id: string
          created_at: string
          id: string
          token_hash: string
        }
        SetofOptions: {
          from: "*"
          to: "agm_nominators"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _agm_positions_json: { Args: { p_ballot_id: string }; Returns: Json }
      _agm_positions_json_excl: {
        Args: {
          p_ballot_id: string
          p_exclude_member: string
          p_exclude_name: string
        }
        Returns: Json
      }
      _agm_proxy_list: { Args: { _ballot: string }; Returns: Json }
      _approval_apply_decline: {
        Args: { p_approver: string; p_reason: string; p_via: string }
        Returns: undefined
      }
      _approval_apply_sign: {
        Args: { p_approver: string; p_path: string; p_via: string }
        Returns: undefined
      }
      _approval_finalize: { Args: { p_request: string }; Returns: undefined }
      _approval_is_eligible_member: {
        Args: { p_club: string; p_member: string }
        Returns: boolean
      }
      _approval_member_offices: {
        Args: { p_club: string; p_member: string }
        Returns: string
      }
      _approval_my_member: { Args: { p_club: string }; Returns: string }
      _approval_notify: {
        Args: {
          p_body: string
          p_club: string
          p_email_url: string
          p_member: string
          p_request: string
          p_title: string
        }
        Returns: undefined
      }
      _approval_token_approver: { Args: { p_token: string }; Returns: string }
      _arrival_penalty_applies: {
        Args: {
          _fee: number
          _peak: boolean
          _penalties_active: boolean
          _scope: string
        }
        Returns: boolean
      }
      _bar_allocate_shift_tip: { Args: { _tip: string }; Returns: undefined }
      _bar_cash_up_final_staff: {
        Args: { _club: string; _staff: string }
        Returns: boolean
      }
      _bar_cash_up_reconcile_saved: {
        Args: { _id: string; _settle: boolean }
        Returns: undefined
      }
      _bar_cash_up_start: { Args: { _club: string }; Returns: string }
      _bar_cash_up_summary: {
        Args: { _club: string; _end: string; _start: string }
        Returns: Json
      }
      _bar_club_use_post: {
        Args: {
          _item: string
          _qty: number
          _reason: string
          _source_id?: string
          _staff_name?: string
        }
        Returns: Json
      }
      _bar_counter_booking_ctx: {
        Args: { _token: string }
        Returns: Record<string, unknown>
      }
      _bar_counter_device: { Args: { _token: string }; Returns: string }
      _bar_earn_tip: {
        Args: { _id: string; _member?: string; _method: string }
        Returns: undefined
      }
      _bar_local_today: { Args: Record<PropertyKey, never>; Returns: string }
      _bar_member_tip_ownership: {
        Args: { _club_id: string; _member_id: string }
        Returns: undefined
      }
      _bar_member_tip_recipient: {
        Args: { _club_id: string; _staff_id: string; _tab_id?: string }
        Returns: string
      }
      _bar_order_json: { Args: { _order_id: string }; Returns: Json }
      _bar_payment_correction_context: {
        Args: { _club_id: string; _tab_id: string }
        Returns: Json
      }
      _bar_payroll_expense_month: {
        Args: { _club: string; _cutoff: string; _since: string }
        Returns: string
      }
      _bar_payroll_period: { Args: { _club_id: string }; Returns: string }
      _bar_payroll_post: {
        Args: {
          _account: Database["public"]["Enums"]["gl_account"]
          _amount: number
          _club: string
          _description: string
          _earned: string
          _paid: string
          _ref: string
        }
        Returns: undefined
      }
      _bar_payroll_since: { Args: { _club_id: string }; Returns: string }
      _bar_prepare_payroll_runs: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      _bar_prepare_tip: {
        Args: {
          _amount: number
          _club: string
          _sale: string
          _staff: string
          _tab: string
        }
        Returns: undefined
      }
      _bar_recognise_account_tips: {
        Args: { _club: string; _member: string }
        Returns: undefined
      }
      _bar_reopen_tab: {
        Args: {
          _action: string
          _device: string
          _reason: string
          _tab: Omit<
            Database["public"]["Tables"]["bar_guest_tabs"]["Row"],
            Database["public"]["Tables"]["bar_guest_tabs"]["ComputedFields"]
          >
          _user: string
        }
        Returns: undefined
      }
      _bar_staff_hours: {
        Args: { _club: string; _from: string; _staff: string; _to: string }
        Returns: number
      }
      _bar_staff_hours_open: {
        Args: { _club: string; _from: string; _staff: string; _to: string }
        Returns: number
      }
      _bar_staff_shift_count: {
        Args: {
          _club_id: string
          _from: string
          _staff_id: string
          _to: string
        }
        Returns: number
      }
      _bar_staff_shift_count_open: {
        Args: {
          _club_id: string
          _from: string
          _staff_id: string
          _to: string
        }
        Returns: number
      }
      _bar_subset: {
        Args: { _actor: string[]; _slugs: string[] }
        Returns: boolean
      }
      _bar_tab_is_overdue: { Args: { _tab_id: string }; Returns: boolean }
      _bar_tab_sales: { Args: { _tab: string }; Returns: number }
      _bar_tip_authorise: {
        Args: { _club: string; _token: string }
        Returns: string
      }
      _booking_arrival_checked: {
        Args: {
          _b: Omit<
            Database["public"]["Tables"]["bookings"]["Row"],
            Database["public"]["Tables"]["bookings"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      _booking_observation_enabled: {
        Args: {
          _b: Omit<
            Database["public"]["Tables"]["bookings"]["Row"],
            Database["public"]["Tables"]["bookings"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      _booking_rule_user: {
        Args: { _booked_by: string; _member: string }
        Returns: string
      }
      _chairman_accept_tournament_invite: {
        Args: {
          p_accept: boolean
          p_divisions?: number[]
          p_registration_id: string
        }
        Returns: Json
      }
      _chairman_charge_tournament_entry_to_account: {
        Args: { p_registration_id: string }
        Returns: Json
      }
      _chairman_family_activate_approved: {
        Args: { _family_member_id: string }
        Returns: boolean
      }
      _champ_account_allowed: {
        Args: { p_host_club_id: string; p_member_id: string }
        Returns: boolean
      }
      _champ_admin_guard: { Args: { p_champ_id: string }; Returns: undefined }
      _champ_device_assert_write: {
        Args: { p_match: string }
        Returns: undefined
      }
      _champ_device_can_mark: { Args: { p_match: string }; Returns: boolean }
      _champ_draw_notice_mode: { Args: { p_champ_id: string }; Returns: string }
      _champ_fee_adjust: {
        Args: { p_fee_id: string; p_new_amount: number; p_note: string }
        Returns: string
      }
      _champ_fixture_draw_notify: {
        Args: { p_kind: string; p_match_ids: string[] }
        Returns: Json
      }
      _champ_partner_can_join_division: {
        Args: {
          p_champ_id: string
          p_group_number: number
          p_member_id: string
        }
        Returns: boolean
      }
      _champ_payment_methods: {
        Args: { p_champ_id: string }
        Returns: string[]
      }
      _champ_record_partner_cover_fee: {
        Args: {
          p_group: number
          p_partner_reg_id: string
          p_payer: string
          p_ref: string
        }
        Returns: string
      }
      _champ_row_unlocked: {
        Args: {
          m: Omit<
            Database["public"]["Tables"]["club_champs_matches"]["Row"],
            Database["public"]["Tables"]["club_champs_matches"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      _champ_unavailability_allowed: {
        Args: { p_champ_id: string }
        Returns: boolean
      }
      _club_fee_age_moves: {
        Args: { p_club_id: string; p_today?: string }
        Returns: {
          age_at_renewal: number
          from_category: string
          from_category_id: string
          member_id: string
          member_name: string
          member_number: string
          renewal_date: string
          to_category: string
          to_category_id: string
          trigger_age: number
        }[]
      }
      _club_fee_age_moves_can: {
        Args: { p_approve: boolean; p_club_id: string }
        Returns: boolean
      }
      _club_junior_body_org: { Args: { _club_id: string }; Returns: string }
      _club_recent_competition_activity: {
        Args: { _as_of?: string; _club_id: string }
        Returns: {
          club_member_id: string
          last_played: string
          results: number
        }[]
      }
      _committee_fee_set: {
        Args: { _club: string; _member: string; _reason: string; _to: string }
        Returns: boolean
      }
      _contact_fixture_opponents: {
        Args: { p_fixture: string; p_kind: string; p_members: string[] }
        Returns: {
          member_id: string
        }[]
      }
      _contact_my_member_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      _contact_person_age: { Args: { p_person: string }; Returns: number }
      _contact_shareable: {
        Args: { p_member: string }
        Returns: {
          guardian_name: string
          is_guardian: boolean
          phone: string
        }[]
      }
      _early_payment_bonus_due: { Args: { _fee: string }; Returns: number }
      _event_guest_can_manage: { Args: { _event_id: string }; Returns: boolean }
      _event_instance_invitees: {
        Args: { _instance_id: string }
        Returns: {
          club_member_id: string
          status: string
        }[]
      }
      _event_instance_light_sessions: {
        Args: { _instance_id: string }
        Returns: {
          booking_id: string
          club_id: string
          court_id: number
          created_at: string
          duration_minutes: number | null
          ended_at: string | null
          fee_charged: number | null
          fee_per_hour: number | null
          id: string
          manual_by_member_id: string | null
          purpose: string
          relay_confirmed_at: string | null
          relay_off_at: string | null
          relay_retry_count: number
          started_at: string
          status: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "light_sessions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      _family_member_category: {
        Args: {
          p_group: string
          p_member: string
          p_primary_category: string
          p_relationship: string
        }
        Returns: string
      }
      _family_payer: { Args: { p_group: string }; Returns: string }
      _family_request_email_officials: {
        Args: { _family_member_id: string; _resend?: boolean }
        Returns: number
      }
      _family_sync_pay_access: { Args: { p_group: string }; Returns: undefined }
      _fee_ledger_date: {
        Args: { p_due: string; p_fee_type: string }
        Returns: string
      }
      _fee_payment_due_date: {
        Args: { p_day: number; p_month: number; p_renewal: string }
        Returns: string
      }
      _free_lights_can_edit: { Args: { _club: string }; Returns: boolean }
      _free_lights_entitled: { Args: { _member: string }; Returns: boolean }
      _free_lights_remaining: { Args: { _member: string }; Returns: number }
      _free_lights_used: {
        Args: { _at?: string; _member: string }
        Returns: number
      }
      _geo_distance_m: {
        Args: { _lat1: number; _lat2: number; _lng1: number; _lng2: number }
        Returns: number
      }
      _invite_amount_cents: { Args: { p_reg_id: string }; Returns: number }
      _invite_reg_id: { Args: { p_token: string }; Returns: string }
      _is_visitor_guest_booking: {
        Args: {
          _event: string
          _guest: string
          _member: string
          _opp: string
          _opp_member: string
          _source: string
          _status: string
          _type: string
        }
        Returns: boolean
      }
      _junior_age_group: { Args: { _dob: string }; Returns: string }
      _junior_auto_confirm: { Args: { p_req: string }; Returns: undefined }
      _junior_band_n: { Args: { _g: string }; Returns: number }
      _junior_body: { Args: { _org: string }; Returns: boolean }
      _junior_body_clubs: {
        Args: { _org: string }
        Returns: {
          club_id: string
          club_name: string
        }[]
      }
      _junior_body_leader_users: {
        Args: { _org: string }
        Returns: {
          user_id: string
        }[]
      }
      _junior_can_lead: {
        Args: { _org: string; _uid: string }
        Returns: boolean
      }
      _junior_can_review: {
        Args: { _req: string; _uid: string }
        Returns: boolean
      }
      _junior_check_details: {
        Args: {
          p_consent: boolean
          p_dob: string
          p_parent_name: string
          p_parent_phone: string
        }
        Returns: undefined
      }
      _junior_check_guardian: {
        Args: {
          p_consent: boolean
          p_dob: string
          p_filled_by: string
          p_parent_email: string
          p_parent_name: string
          p_parent_phone: string
        }
        Returns: boolean
      }
      _junior_check_id: {
        Args: { p_club: string; p_dob: string; p_except: string; p_id: string }
        Returns: string
      }
      _junior_family_invite: {
        Args: { p_token: string }
        Returns: {
          created_at: string
          created_by: string | null
          email_sent_at: string | null
          email_sent_to: string | null
          expires_at: string
          id: string
          note: string | null
          org_id: string
          parent_email: string | null
          parent_name: string | null
          parent_phone: string | null
          revoked_at: string | null
          token_hash: string
          whatsapp_sent_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "junior_family_invites"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _junior_gender_group: { Args: { _g: string }; Returns: string }
      _junior_link_org: { Args: { _token: string }; Returns: string }
      _junior_mark_player: {
        Args: { _actor: string; _person: string }
        Returns: undefined
      }
      _junior_mask_name: { Args: { _name: string }; Returns: string }
      _junior_notify_request: { Args: { p_req: string }; Returns: undefined }
      _junior_player_eval: {
        Args: {
          _admin_set_at: string
          _admin_state: string
          _group: string
          _known_age: number
          _last_on: string
        }
        Returns: Record<string, unknown>
      }
      _junior_save_dob: {
        Args: { _dob: string; _person: string }
        Returns: undefined
      }
      _junior_send_consent: { Args: { p_req: string }; Returns: undefined }
      _junior_squads_can_manage: {
        Args: { _club_id: string; _org_id: string; _uid: string }
        Returns: boolean
      }
      _ladder_follow_rating: {
        Args: { _club_id: string; _member_id: string }
        Returns: undefined
      }
      _ladder_game_effect: {
        Args: { _club_id: string; _source: string }
        Returns: string
      }
      _ladder_neighbour: {
        Args: { _above: boolean; _club_id: string; _member_id: string }
        Returns: string
      }
      _ladder_position_rating_adjust: {
        Args: {
          _club_id: string
          _source: string
          _source_id: string
          _winner: string
        }
        Returns: undefined
      }
      _ladder_rating_change: {
        Args: {
          _club_id: string
          _member_id: string
          _opp_rating: number
          _source: string
          _source_id: string
          _won: boolean
        }
        Returns: undefined
      }
      _ladder_rating_of: {
        Args: { _club_id: string; _member_id: string }
        Returns: number
      }
      _ladder_start_rating: {
        Args: { _club_id: string; _member_id: string }
        Returns: number
      }
      _ladder_unranked_check: {
        Args: { _club_id: string; _member_id: string; _source: string }
        Returns: undefined
      }
      _league_fee_next_due: {
        Args: { _day: number; _month: number }
        Returns: string
      }
      _league_fee_upsert_draft: {
        Args: {
          _amount: number
          _assoc_id: string
          _club_id: string
          _due: string
          _member_id: string
          _overwrite: boolean
          _season: number
        }
        Returns: string
      }
      _league_link_guard: { Args: { _club_id: string }; Returns: string[] }
      _league_side_members: {
        Args: {
          _code1: string
          _code2: string
          _ident: Json
          _mid1: string
          _mid2: string
          _name1: string
          _name2: string
        }
        Returns: {
          p1: string
          p2: string
        }[]
      }
      _ledger_actor_name: {
        Args: { p_club: string; p_user: string }
        Returns: string
      }
      _match_rollups_for_member: {
        Args: { target_member_id: string }
        Returns: {
          created_at: string
          duration_s: number
          game_scores: string
          is_player_a: boolean
          is_win: boolean
          match_date: string
          match_id: string
          opponent_id: string
          points_against: number
          points_for: number
          score: string
          sets_against: number
          sets_for: number
        }[]
      }
      _meeting_minutes_doc: {
        Args: {
          p_minutes: string
          p_name: string
          p_path: string
          p_size: number
          p_title: string
          p_visible: boolean
        }
        Returns: string
      }
      _meeting_my_member: { Args: { p_club: string }; Returns: string }
      _member_is_under_age: {
        Args: { p_age: number; p_member_id: string; p_on: string }
        Returns: boolean
      }
      _member_net_credit: {
        Args: { _club_id: string; _member_id: string }
        Returns: number
      }
      _member_perm_slugs: { Args: { _member_id: string }; Returns: string[] }
      _member_person_candidate: {
        Args: { p_member_id: string }
        Returns: string
      }
      _member_recent_competition_count: {
        Args: { _as_of?: string; _member_id: string }
        Returns: number
      }
      _membership_application_email_committee: {
        Args: { _member_id: string; _test_email?: string }
        Returns: number
      }
      _notify_event_light_attendance: {
        Args: { _instance_id: string }
        Returns: undefined
      }
      _post_booking_penalty: {
        Args: {
          _amount: number
          _b: Omit<
            Database["public"]["Tables"]["bookings"]["Row"],
            Database["public"]["Tables"]["bookings"]["ComputedFields"]
          >
          _kind: string
          _reason: string
        }
        Returns: string
      }
      _rating_games_from_score: { Args: { _score: string }; Returns: number[] }
      _rating_result_is_forfeit: {
        Args: { _source_id: string }
        Returns: boolean
      }
      _rating_saved_games: {
        Args: {
          _club_id: string
          _member_id: string
          _source: string
          _source_id: string
          _won: boolean
        }
        Returns: number[]
      }
      _rating_score_based_delta: {
        Args: {
          _loser_games: number
          _opponent: number
          _rating: number
          _won: boolean
        }
        Returns: number
      }
      _sa_id_dob: { Args: { _id: string }; Returns: string }
      _settle_member_renewal_invoices: {
        Args: { _member: string }
        Returns: number
      }
      _slot_watch_notify: {
        Args: {
          p_court_id: number
          p_date: string
          p_end: string
          p_start: string
        }
        Returns: number
      }
      _tournament_entry_pilot: { Args: { p_champ: string }; Returns: boolean }
      _tournament_join_can_activate: {
        Args: { p_member_id: string }
        Returns: boolean
      }
      _tournament_join_club_ok: {
        Args: { p_champ_id: string; p_club_id: string }
        Returns: boolean
      }
      _tournament_join_ensure_entry: {
        Args: {
          p_champ_id: string
          p_entered_by?: string
          p_member_id: string
          p_source: string
        }
        Returns: string
      }
      _tournament_join_mask_email: {
        Args: { p_email: string }
        Returns: string
      }
      _tournament_join_open: { Args: { p_champ_id: string }; Returns: boolean }
      _visitor_fee_credit_covers: {
        Args: {
          _club_id: string
          _club_member_id: string
          _exclude_booking: string
          _fee: number
        }
        Returns: boolean
      }
      _visitor_fee_unused_prepayment: {
        Args: {
          _booking_id: string
          _club_id: string
          _club_member_id: string
          _fee: number
        }
        Returns: string
      }
      _visitor_pass_email_committee: {
        Args: { _pass_id: string; _test_email?: string }
        Returns: number
      }
      accept_tournament_invite: {
        Args: {
          p_accept: boolean
          p_divisions?: number[]
          p_registration_id: string
        }
        Returns: Json
      }
      add_to_bar_guest_tab: {
        Args: { _lines: Json; _tab_id: string; _token: string }
        Returns: Json
      }
      admin_add_member_outstanding_balance: {
        Args: {
          _amount: number
          _club_id: string
          _club_member_id: string
          _date: string
          _description: string
          _request_id: string
        }
        Returns: Json
      }
      admin_adjust_ranking_points: {
        Args: { _delta: number; _member_id: string; _reason: string }
        Returns: number
      }
      admin_bill_member_fee: {
        Args: {
          _amount: number
          _club_member_id: string
          _date?: string
          _fee_label: string
          _fee_type?: string
          _income_account: string
        }
        Returns: Json
      }
      admin_confirm_booking_no_show: {
        Args: { _booking_id: string; _note?: string }
        Returns: Json
      }
      admin_correct_rubber_participant: {
        Args: {
          p_fixture_id: string
          p_player_code: string
          p_player_name: string
          p_position: number
          p_reason?: string
          p_side: string
        }
        Returns: Json
      }
      admin_decide_visitor_pass: {
        Args: { p_approve: boolean; p_pass_id: string; p_reason?: string }
        Returns: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          club_id: string
          club_member_id: string
          created_at: string
          fee_category_id: string | null
          fee_payment_id: string | null
          id: string
          pass_kind: string
          status: string
          updated_at: string
          valid_from: string | null
          valid_until: string | null
        }
        SetofOptions: {
          from: "*"
          to: "club_visitor_passes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_delete_journal_group: {
        Args: { _journal_ref: string; _note?: string }
        Returns: Json
      }
      admin_ignore_booking_no_show: {
        Args: { _booking_id: string; _note?: string }
        Returns: Json
      }
      admin_list_club_visitors: {
        Args: { _club_id: string }
        Returns: {
          category: string
          club_id: string
          created_at: string
          email: string
          first_name: string
          home_club_name: string
          id: string
          last_name: string
          member_number: string
          phone: string
        }[]
      }
      admin_list_unclaimed_club_members: {
        Args: { _club_id: string }
        Returns: {
          club_subdomain: string
          email: string
          full_name: string
          league_name: string
          member_id: string
          nsa_number: string
          phone: string
        }[]
      }
      admin_mark_booking_arrived: {
        Args: { _booking_id: string }
        Returns: Json
      }
      admin_pair_doubles_players: {
        Args: {
          p_champ_id: string
          p_group_number: number
          p_member_a: string
          p_member_b: string
        }
        Returns: Json
      }
      admin_post_journal: {
        Args: {
          _club_id: string
          _date: string
          _lines: Json
          _reason: string
          _reference: string
          _request_id: string
        }
        Returns: Json
      }
      admin_post_member_correction: {
        Args: {
          _amount: number
          _club_id: string
          _club_member_id: string
          _date: string
          _description: string
          _direction: string
          _request_id: string
        }
        Returns: Json
      }
      admin_reorder_ladder: {
        Args: { gender_filter: string; player_ids: string[] }
        Returns: undefined
      }
      admin_replace_champ_player: {
        Args: { p_match_id: string; p_new_member_id: string; p_slot: string }
        Returns: Json
      }
      admin_resolve_duplicate_member: {
        Args: { _reason?: string; _source_id: string; _target_id: string }
        Returns: Json
      }
      admin_restore_ignored_no_show: {
        Args: { _penalty_id: string }
        Returns: Json
      }
      admin_restore_released_booking: {
        Args: { _booking_id: string }
        Returns: Json
      }
      admin_reverse_journal_group: {
        Args: { _journal_ref: string; _note?: string }
        Returns: Json
      }
      admin_set_competition_status: {
        Args: {
          _association_id?: string
          _club_member_id: string
          _league_status?: string
          _ssa_number?: string
          _ssa_status?: string
        }
        Returns: undefined
      }
      admin_set_cross_gender_ladder: {
        Args: { p_club_id: string; p_member_ids: string[] }
        Returns: undefined
      }
      admin_set_member_standing: {
        Args: {
          _member_id: string
          _reason?: string
          _rule?: string
          _status: string
          _until?: string
        }
        Returns: Json
      }
      admin_set_round_play_by: {
        Args: { p_play_by: string; p_round_id: string }
        Returns: Json
      }
      admin_set_round_timed: { Args: { p_round_id: string }; Returns: Json }
      admin_waive_booking_penalty: {
        Args: { _penalty_id: string; _reason: string }
        Returns: Json
      }
      afs_can_prepare: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      age_from_id_prefix: { Args: { _id: string }; Returns: number }
      age_group_for_age: { Args: { _age: number }; Returns: string }
      agm_add_nomination_recipients: {
        Args: { p_ballot_id: string; p_member_ids: string[] }
        Returns: {
          club_member_id: string
          token: string
        }[]
      }
      agm_appoint_proxy: {
        Args: { p_proxy_member_id: string; p_token: string }
        Returns: undefined
      }
      agm_ballot_for_token: { Args: { p_token: string }; Returns: Json }
      agm_ballot_results: { Args: { p_ballot_id: string }; Returns: Json }
      agm_ballot_turnout: {
        Args: { p_ballot_id: string }
        Returns: {
          club_member_id: string
          name: string
          voted: boolean
        }[]
      }
      agm_cast_vote: {
        Args: { p_choices: Json; p_declared: boolean; p_token: string }
        Returns: string
      }
      agm_document_is_attached: { Args: { p_path: string }; Returns: boolean }
      agm_extend_deadline: {
        Args: { p_ballot_id: string; p_deadline: string }
        Returns: undefined
      }
      agm_finalize_agenda: { Args: { p_ballot_id: string }; Returns: undefined }
      agm_finalize_nominations: {
        Args: { p_ballot_id: string }
        Returns: undefined
      }
      agm_invite_for_token: { Args: { p_token: string }; Returns: Json }
      agm_issue_invites: {
        Args: { p_ballot_id: string; p_member_ids: string[] }
        Returns: {
          club_member_id: string
          token: string
        }[]
      }
      agm_nominate: {
        Args: { p_nominee_id: string; p_position_id: string; p_token: string }
        Returns: string
      }
      agm_nomination_for_token: { Args: { p_token: string }; Returns: Json }
      agm_open_ballot: {
        Args: { p_ballot_id: string; p_member_ids: string[] }
        Returns: {
          club_member_id: string
          token: string
        }[]
      }
      agm_open_nominations: {
        Args: {
          p_ballot_id: string
          p_close_at: string
          p_member_ids: string[]
        }
        Returns: {
          club_member_id: string
          token: string
        }[]
      }
      agm_open_runoff: {
        Args: { p_ballot_id: string; p_deadline: string }
        Returns: string
      }
      agm_proxy_search: {
        Args: { p_query: string; p_token: string }
        Returns: {
          club_member_id: string
          name: string
        }[]
      }
      agm_proxy_summary: { Args: { p_ballot_id: string }; Returns: Json }
      agm_reissue_nomination_token: {
        Args: { p_ballot_id: string; p_member_id: string }
        Returns: string
      }
      agm_reissue_token: {
        Args: { p_ballot_id: string; p_member_id: string }
        Returns: string
      }
      agm_reopen_agenda: { Args: { p_ballot_id: string }; Returns: undefined }
      agm_respond_nomination: {
        Args: { p_accept: boolean; p_nomination_id: string; p_token: string }
        Returns: undefined
      }
      agm_respond_proxy: {
        Args: { p_accept: boolean; p_proxy_id: string; p_token: string }
        Returns: undefined
      }
      agm_rsvp: {
        Args: { p_response: string; p_token: string }
        Returns: undefined
      }
      agm_search_nominees: {
        Args: { p_query: string; p_token: string }
        Returns: {
          club_member_id: string
          name: string
        }[]
      }
      agm_update_agenda: {
        Args: { p_agenda: Json; p_ballot_id: string }
        Returns: undefined
      }
      agm_update_meeting: {
        Args: {
          p_ballot_id: string
          p_details: string
          p_documents: Json
          p_meeting_at: string
          p_venue: string
        }
        Returns: undefined
      }
      agm_voter_candidates: {
        Args: { p_club_id: string }
        Returns: {
          age: number
          annual_fee_paid: boolean
          club_member_id: string
          email: string
          has_fee_record: boolean
          member_number: string
          name: string
          suggested: boolean
        }[]
      }
      ai_apply_champ_repair: {
        Args: { p_champ: string; p_changes: Json }
        Returns: Json
      }
      ai_correct_champ_result: {
        Args: {
          p_games: Json
          p_match_id: string
          p_preview?: boolean
          p_reason?: string
        }
        Returns: Json
      }
      ai_replace_tournament_player: {
        Args: {
          p_champ_id: string
          p_new_member: string
          p_old_member: string
          p_only_match_ids?: string[]
          p_preview?: boolean
        }
        Returns: Json
      }
      ai_rollback_champ_repair: {
        Args: { p_champ: string; p_snapshot: Json }
        Returns: Json
      }
      allocate_next_member_number: {
        Args: { _club_id: string }
        Returns: string
      }
      apply_ladder_adjustments: {
        Args: {
          _adjustments: Json
          _association_id: string
          _club_id: string
          _fixture_id: string
          _summary?: string
        }
        Returns: string
      }
      apply_ladder_result: {
        Args: {
          _club_id: string
          _loser_member_id: string
          _movement?: string
          _source?: string
          _source_id?: string
          _winner_member_id: string
        }
        Returns: boolean
      }
      apply_office_role: {
        Args: {
          p_club_member_id: string
          p_keep_club_admin?: boolean
          p_role_name: string
        }
        Returns: undefined
      }
      apply_payfast_actual_fee: {
        Args: { _club_id: string; _fee: number; _reference: string }
        Returns: number
      }
      apply_registration_division_choices: {
        Args: { p_registration_id: string }
        Returns: undefined
      }
      apply_to_club_as_existing_person: {
        Args: { p_club_id: string }
        Returns: string
      }
      approval_comment: {
        Args: { p_note: string; p_request: string }
        Returns: undefined
      }
      approval_create: {
        Args: {
          p_amount: number
          p_approvers: string[]
          p_attachments?: Json
          p_club: string
          p_description: string
          p_id: string
          p_signature_path: string
          p_topic: string
        }
        Returns: string
      }
      approval_decline: {
        Args: { p_reason: string; p_request: string }
        Returns: undefined
      }
      approval_eligible_members: { Args: { p_club: string }; Returns: Json }
      approval_list: { Args: { p_club: string }; Returns: Json }
      approval_log_view: { Args: { p_request: string }; Returns: undefined }
      approval_sign: {
        Args: { p_request: string; p_signature_path: string }
        Returns: undefined
      }
      approval_token_decline: {
        Args: { p_reason: string; p_token: string }
        Returns: undefined
      }
      approval_token_sign: {
        Args: { p_signature_path: string; p_token: string }
        Returns: undefined
      }
      approval_token_view: { Args: { p_token: string }; Returns: Json }
      approval_withdraw: { Args: { p_request: string }; Returns: undefined }
      approve_club_claim: { Args: { _request_id: string }; Returns: string }
      approve_ladder_move_pending: {
        Args: { _pending_id: string }
        Returns: boolean
      }
      approve_ranking_points_pending: {
        Args: { _note?: string; _pending_id: string }
        Returns: undefined
      }
      archive_club_season: {
        Args: {
          _association_id?: string
          _club_id: string
          _reason?: string
          _season_year: number
        }
        Returns: number
      }
      assign_role_to_member: {
        Args: { _club_id: string; _member_id: string; _role_name: string }
        Returns: undefined
      }
      association_add_placeholder_player: {
        Args: {
          _is_reserve?: boolean
          _league_number?: string
          _name: string
          _player_rank?: number
          _team_id: string
          _tenant_id: string
        }
        Returns: string
      }
      association_create_team: {
        Args: {
          _category?: string
          _club_id: string
          _code?: string
          _is_reserve?: boolean
          _level?: number
          _name: string
          _season_year?: number
          _tenant_id: string
        }
        Returns: string
      }
      association_league_team_players: {
        Args: { _team_id: string; _tenant_id: string }
        Returns: {
          is_captain: boolean
          is_reserve: boolean
          league_number: string
          member_id: string
          player_name: string
          player_rank: number
          registration_id: string
        }[]
      }
      association_league_teams: {
        Args: { _season_year?: number; _tenant_id: string }
        Returns: {
          category: string
          club_id: string
          club_name: string
          created_by_association: boolean
          is_reserve: boolean
          level: number
          player_count: number
          season_year: number
          team_code: string
          team_id: string
          team_name: string
        }[]
      }
      association_save_fixtures: {
        Args: {
          _fixtures: Json
          _platform_association_id: string
          _tenant_id: string
        }
        Returns: number
      }
      association_save_season_fixtures: {
        Args: {
          _fixtures: Json
          _platform_association_id: string
          _replace_unplayed?: boolean
          _season_id: string
          _tenant_id: string
        }
        Returns: number
      }
      association_structure_clubs: {
        Args: { _tenant_id: string }
        Returns: {
          club_id: string
          logo_url: string
          name: string
          subdomain: string
          tenant_type: string
        }[]
      }
      auto_complete_past_tournaments: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      award_ranking_points_for_result: {
        Args: {
          _club_id: string
          _loser_member_id: string
          _source_id: string
          _source_type: string
          _weight?: number
          _winner_member_id: string
        }
        Returns: string
      }
      bar_accepting_orders: { Args: { _club_id: string }; Returns: boolean }
      bar_account_charge_preview:
        | {
            Args: { _club_member_id: string }
            Returns: {
              allowance: number
              bar_gated: boolean
              current_owing: number
              shop_gated: boolean
            }[]
          }
        | {
            Args: { _club_member_id: string; _sync_secret: string }
            Returns: {
              allowance: number
              bar_gated: boolean
              current_owing: number
              shop_gated: boolean
            }[]
          }
      bar_add_staff_attendance: {
        Args: {
          _club_id: string
          _end: string
          _reason: string
          _staff: string
          _start: string
        }
        Returns: string
      }
      bar_admin_remove_zero_tab: {
        Args: { _club_id: string; _tab_id: string }
        Returns: undefined
      }
      bar_admin_tab_to_member_account: {
        Args: { _club_id: string; _club_member_id?: string; _tab_id: string }
        Returns: Json
      }
      bar_allow_negative_stock: { Args: { _club: string }; Returns: boolean }
      bar_can_correct_payment: { Args: { _club_id: string }; Returns: boolean }
      bar_can_manage_pins: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      bar_cash_up_admin_correct: {
        Args: {
          _card_counted: number
          _counted_cash: number
          _id: string
          _note: string
          _payouts: Json
          _reason: string
        }
        Returns: {
          actor_user_id: string | null
          card_counted: number | null
          card_expected: number | null
          closed_by_device: string | null
          closed_by_name: string | null
          club_id: string
          counted_cash: number
          created_at: string
          expected_cash: number
          id: string
          note: string | null
          period_end: string
          period_start: string
          tips_paid_at_cash_up: number
          totals: NonNullable<Json>
          variance: number
          write_off_amount: number
          written_off: boolean
        }
        SetofOptions: {
          from: "*"
          to: "bar_cash_ups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      bar_cash_up_admin_correct_full: {
        Args: {
          _card_counted: number
          _counted_cash: number
          _expected: Json
          _id: string
          _note: string
          _payouts: Json
          _reason: string
          _write_off: boolean
        }
        Returns: {
          actor_user_id: string | null
          card_counted: number | null
          card_expected: number | null
          closed_by_device: string | null
          closed_by_name: string | null
          club_id: string
          counted_cash: number
          created_at: string
          expected_cash: number
          id: string
          note: string | null
          period_end: string
          period_start: string
          tips_paid_at_cash_up: number
          totals: NonNullable<Json>
          variance: number
          write_off_amount: number
          written_off: boolean
        }
        SetofOptions: {
          from: "*"
          to: "bar_cash_ups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      bar_cash_up_admin_update: {
        Args: {
          _card_counted: number
          _counted_cash: number
          _id: string
          _note: string
          _reason: string
        }
        Returns: {
          actor_user_id: string | null
          card_counted: number | null
          card_expected: number | null
          closed_by_device: string | null
          closed_by_name: string | null
          club_id: string
          counted_cash: number
          created_at: string
          expected_cash: number
          id: string
          note: string | null
          period_end: string
          period_start: string
          tips_paid_at_cash_up: number
          totals: NonNullable<Json>
          variance: number
          write_off_amount: number
          written_off: boolean
        }
        SetofOptions: {
          from: "*"
          to: "bar_cash_ups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      bar_cash_up_close: {
        Args: {
          _club_id: string
          _counted_cash: number
          _note: string
          _period_start: string
          _request_id: string
          _token?: string
        }
        Returns: Json
      }
      bar_cash_up_close_v2: {
        Args: {
          _card_counted: number
          _club_id: string
          _counted_cash: number
          _note: string
          _period_start: string
          _request_id: string
          _tip_payouts: Json
          _token?: string
          _write_off: boolean
        }
        Returns: Json
      }
      bar_cash_up_edit_payouts: { Args: { _id: string }; Returns: Json }
      bar_cash_up_edit_staff: { Args: { _id: string }; Returns: Json }
      bar_cash_up_history: {
        Args: { _club_id: string; _token?: string }
        Returns: {
          actor_user_id: string | null
          card_counted: number | null
          card_expected: number | null
          closed_by_device: string | null
          closed_by_name: string | null
          club_id: string
          counted_cash: number
          created_at: string
          expected_cash: number
          id: string
          note: string | null
          period_end: string
          period_start: string
          tips_paid_at_cash_up: number
          totals: NonNullable<Json>
          variance: number
          write_off_amount: number
          written_off: boolean
        }[]
        SetofOptions: {
          from: "*"
          to: "bar_cash_ups"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      bar_cash_up_preview: {
        Args: { _club_id: string; _token?: string }
        Returns: Json
      }
      bar_cash_up_report: {
        Args: { _club_id: string; _from: string; _to: string }
        Returns: {
          actor_user_id: string | null
          card_counted: number | null
          card_expected: number | null
          closed_by_device: string | null
          closed_by_name: string | null
          club_id: string
          counted_cash: number
          created_at: string
          expected_cash: number
          id: string
          note: string | null
          period_end: string
          period_start: string
          tips_paid_at_cash_up: number
          totals: NonNullable<Json>
          variance: number
          write_off_amount: number
          written_off: boolean
        }[]
        SetofOptions: {
          from: "*"
          to: "bar_cash_ups"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      bar_cash_up_undo: {
        Args: { _id: string; _reason: string }
        Returns: Json
      }
      bar_close_work_shift: {
        Args: { _club_id: string; _token?: string }
        Returns: undefined
      }
      bar_club_use:
        | {
            Args: { _item: string; _qty: number; _reason: string }
            Returns: Json
          }
        | {
            Args: {
              _date: string
              _item: string
              _qty: number
              _reason: string
            }
            Returns: Json
          }
      bar_club_use_unit_cost: {
        Args: {
          _item: Omit<
            Database["public"]["Tables"]["bar_items"]["Row"],
            Database["public"]["Tables"]["bar_items"]["ComputedFields"]
          >
        }
        Returns: number
      }
      bar_confirm_payroll_run: {
        Args: { _lines: Json; _run_id: string }
        Returns: undefined
      }
      bar_correct_staff_attendance: {
        Args: { _end: string; _id: string; _reason: string; _start: string }
        Returns: undefined
      }
      bar_correct_terminal_to_member: {
        Args: {
          _club_id: string
          _expected: string
          _reason: string
          _tab_id: string
        }
        Returns: Json
      }
      bar_cost_of_sales: {
        Args: { _club: string; _from: string; _to: string }
        Returns: {
          category: string
          cogs: number
          division: string
          item_name: string
          quantity: number
          revenue: number
          sold_item_id: string
          uncosted_lines: number
        }[]
      }
      bar_costing_enabled: { Args: { _club: string }; Returns: boolean }
      bar_counter_account_with_tip: {
        Args: {
          _staff_id: string
          _tab_id: string
          _tip: number
          _token: string
        }
        Returns: Json
      }
      bar_counter_add_to_tab:
        | {
            Args: {
              _club_id?: string
              _lines: Json
              _tab_id: string
              _token?: string
            }
            Returns: Json
          }
        | {
            Args: {
              _club_id?: string
              _lines: Json
              _operator?: string
              _tab_id: string
              _token?: string
            }
            Returns: Json
          }
      bar_counter_approve_online: {
        Args: {
          _club_id?: string
          _reason?: string
          _tab_id: string
          _token?: string
        }
        Returns: Json
      }
      bar_counter_board: {
        Args: { _club_id?: string; _token?: string }
        Returns: Json
      }
      bar_counter_book_for_member: {
        Args: {
          _court_id: number
          _date: string
          _member_id: string
          _opponent_member_id?: string
          _start_time: string
          _token: string
        }
        Returns: Json
      }
      bar_counter_booking_day: {
        Args: { _date: string; _member_id: string; _token: string }
        Returns: Json
      }
      bar_counter_bookings_state: { Args: { _token: string }; Returns: Json }
      bar_counter_cancel_member_booking: {
        Args: { _booking_id: string; _member_id: string; _token: string }
        Returns: Json
      }
      bar_counter_charge_member_account: {
        Args: { _club_id?: string; _tab_id: string; _token?: string }
        Returns: Json
      }
      bar_counter_close_empty_tab: {
        Args: { _club_id?: string; _tab_id: string; _token?: string }
        Returns: Json
      }
      bar_counter_club_use: {
        Args: {
          _lines: Json
          _reason: string
          _request_id: string
          _token: string
        }
        Returns: Json
      }
      bar_counter_context: {
        Args: { _club_id: string; _token: string }
        Returns: string
      }
      bar_counter_device_for_token: {
        Args: { _token: string }
        Returns: string
      }
      bar_counter_end_shift: { Args: { _token: string }; Returns: undefined }
      bar_counter_member_bookings: {
        Args: { _member_id: string; _token: string }
        Returns: Json
      }
      bar_counter_notify_ready: {
        Args: {
          _club_id?: string
          _line_ids: string[]
          _resend?: boolean
          _token?: string
        }
        Returns: Json
      }
      bar_counter_open_state: {
        Args: { _club_id?: string; _token?: string }
        Returns: Json
      }
      bar_counter_open_tab:
        | {
            Args: { _club_id?: string; _guest_name: string; _token?: string }
            Returns: Json
          }
        | {
            Args: {
              _club_id?: string
              _guest_name: string
              _guest_phone?: string
              _token?: string
            }
            Returns: Json
          }
        | {
            Args: {
              _club_id?: string
              _guest_name: string
              _guest_phone?: string
              _operator?: string
              _token?: string
            }
            Returns: Json
          }
        | {
            Args: {
              _club_id?: string
              _club_member_id?: string
              _guest_name: string
              _guest_phone?: string
              _operator?: string
              _token?: string
            }
            Returns: Json
          }
      bar_counter_operators: { Args: { _club_id: string }; Returns: Json }
      bar_counter_orders: {
        Args: { _club_id?: string; _status?: string; _token?: string }
        Returns: Json
      }
      bar_counter_recent_app_orders: {
        Args: {
          _club_id?: string
          _minutes?: number
          _tab_id: string
          _token: string
        }
        Returns: {
          bar_item_id: string
          item_name: string
          ordered_at: string
          quantity: number
        }[]
      }
      bar_counter_remove_operator: {
        Args: { _club_id: string; _device_id: string }
        Returns: Json
      }
      bar_counter_remove_tab_item: {
        Args: { _reason: string; _sale_id: string; _token: string }
        Returns: Json
      }
      bar_counter_reopen_tab: {
        Args: {
          _club_id?: string
          _reason: string
          _tab_id: string
          _token?: string
        }
        Returns: Json
      }
      bar_counter_revoke_devices: { Args: { _club_id: string }; Returns: Json }
      bar_counter_search_members: {
        Args: { _club_id?: string; _query: string; _token?: string }
        Returns: Json
      }
      bar_counter_set_delivered: {
        Args: {
          _club_id?: string
          _delivered: number
          _line_id: string
          _token?: string
        }
        Returns: Json
      }
      bar_counter_set_open: {
        Args: {
          _club_id?: string
          _open: boolean
          _operator?: string
          _token?: string
        }
        Returns: Json
      }
      bar_counter_set_pin:
        | {
            Args: { _club_id: string; _label?: string; _pin: string }
            Returns: Json
          }
        | {
            Args: {
              _club_id: string
              _device_id?: string
              _label?: string
              _pin: string
            }
            Returns: Json
          }
      bar_counter_settle_tab: {
        Args: {
          _club_id?: string
          _method: string
          _tab_id: string
          _token?: string
        }
        Returns: Json
      }
      bar_counter_settle_with_tip: {
        Args: {
          _method: string
          _staff_id: string
          _tab_id: string
          _tip: number
          _token: string
        }
        Returns: Json
      }
      bar_counter_shift_status: { Args: { _token: string }; Returns: Json }
      bar_counter_start_shift: {
        Args: {
          _kind: string
          _split?: boolean
          _start?: string
          _token: string
        }
        Returns: Json
      }
      bar_counter_start_shift_with_tips: {
        Args: {
          _kind: string
          _start?: string
          _tip_mode?: string
          _token: string
        }
        Returns: Json
      }
      bar_counter_status: { Args: { _club_id: string }; Returns: Json }
      bar_counter_topup_member: {
        Args: {
          _amount: number
          _club_member_id: string
          _method: string
          _request_id: string
          _token?: string
        }
        Returns: Json
      }
      bar_counter_unlock: {
        Args: { _code: string; _pin: string }
        Returns: Json
      }
      bar_guest_cancel_counter_payment: {
        Args: { _tab_id: string; _token: string }
        Returns: Json
      }
      bar_guest_orders: {
        Args: { _tab_id: string; _token: string }
        Returns: Json
      }
      bar_item_income_account: {
        Args: { _club: string; _item: string }
        Returns: Database["public"]["Enums"]["gl_account"]
      }
      bar_item_on_menu: {
        Args: {
          _item: Omit<
            Database["public"]["Tables"]["bar_items"]["Row"],
            Database["public"]["Tables"]["bar_items"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      bar_item_valid_now: {
        Args: {
          _at?: string
          _item: Omit<
            Database["public"]["Tables"]["bar_items"]["Row"],
            Database["public"]["Tables"]["bar_items"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      bar_made_to_order_sold: {
        Args: { _club_id: string }
        Returns: {
          bar_item_id: string
          sold_qty: number
        }[]
      }
      bar_member_cart_account_with_tip: {
        Args: {
          _club_id: string
          _club_member_id: string
          _lines: Json
          _request_id: string
          _staff_id?: string
          _tip: number
        }
        Returns: Json
      }
      bar_member_tab_account_with_tip: {
        Args: {
          _club_member_id: string
          _staff_id?: string
          _tab_id: string
          _tip: number
          _token: string
        }
        Returns: Json
      }
      bar_member_tip_staff: {
        Args: { _club_id: string }
        Returns: {
          id: string
          name: string
        }[]
      }
      bar_open_tabs: { Args: { _club_id: string }; Returns: Json }
      bar_order_process_status: { Args: { _club_id: string }; Returns: boolean }
      bar_pay_staff_tips: {
        Args: {
          _amount: number
          _club_id: string
          _request_id: string
          _staff_id: string
          _token?: string
        }
        Returns: undefined
      }
      bar_payment_correction_preview: {
        Args: { _club_id: string; _tab_id: string }
        Returns: Json
      }
      bar_post_sale_journal: {
        Args: {
          _sale: Omit<
            Database["public"]["Tables"]["bar_visitor_sales"]["Row"],
            Database["public"]["Tables"]["bar_visitor_sales"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      bar_post_tab_group_journal: {
        Args: {
          _at: string
          _club_id: string
          _method: string
          _tab_id: string
        }
        Returns: undefined
      }
      bar_prepare_payroll_run_now: {
        Args: { _club_id: string }
        Returns: string
      }
      bar_qr_account_with_tip: {
        Args: {
          _club_member_id: string
          _pin: string
          _staff_id: string
          _tab_id: string
          _tip: number
          _token: string
        }
        Returns: Json
      }
      bar_qr_cart_account_with_tip: {
        Args: {
          _club_member_id: string
          _code: string
          _lines: Json
          _pin: string
          _staff_id: string
          _tip: number
        }
        Returns: Json
      }
      bar_qr_charge_guest_tab_member: {
        Args: {
          _club_member_id: string
          _pin: string
          _tab_id: string
          _token: string
        }
        Returns: Json
      }
      bar_qr_charge_guest_tab_member_session: {
        Args: {
          _club_member_id: string
          _sync_secret?: string
          _tab_id: string
          _token: string
        }
        Returns: Json
      }
      bar_qr_charge_member: {
        Args: {
          _club_id: string
          _club_member_id: string
          _lines: Json
          _pin: string
        }
        Returns: Json
      }
      bar_qr_charge_member_session: {
        Args: { _club_id: string; _club_member_id: string; _lines: Json }
        Returns: Json
      }
      bar_qr_lookup_member: {
        Args: { _club_id: string; _number: string }
        Returns: {
          display_name: string
          has_pin: boolean
          id: string
        }[]
      }
      bar_refresh_dependents: {
        Args: { _stock_id: string }
        Returns: undefined
      }
      bar_request_settlement_with_tip: {
        Args: {
          _method: string
          _staff_id: string
          _tab_id: string
          _tip: number
          _token: string
        }
        Returns: Json
      }
      bar_resolve_member_by_number: {
        Args: { _club_id: string; _number: string }
        Returns: {
          club_member_number: string
          has_pin: boolean
          id: string
          name: string
        }[]
      }
      bar_review_shift_tips: { Args: { _club_id: string }; Returns: undefined }
      bar_search_members: {
        Args: { _club_id: string; _q: string }
        Returns: {
          club_member_number: string
          has_pin: boolean
          id: string
          name: string
          phone_hint: string
        }[]
      }
      bar_set_average_cost: {
        Args: { _cost_per_purchase_unit: number; _item: string; _note: string }
        Returns: number
      }
      bar_set_normal_shift_opening: {
        Args: { _club_id: string; _time: string }
        Returns: undefined
      }
      bar_set_order_process: {
        Args: { _club_id: string; _enabled: boolean }
        Returns: Json
      }
      bar_set_staff_pay: {
        Args: {
          _amount: number
          _basis: string
          _club_id: string
          _staff_id: string
        }
        Returns: undefined
      }
      bar_set_staff_payday: {
        Args: { _club_id: string; _day: number }
        Returns: undefined
      }
      bar_set_staff_salary: {
        Args: { _amount: number; _club_id: string; _staff_id: string }
        Returns: undefined
      }
      bar_set_tab_tip: {
        Args: {
          _amount: number
          _counter_token?: string
          _staff_id: string
          _tab_id: string
          _tab_token: string
        }
        Returns: undefined
      }
      bar_set_tip_switch: {
        Args: { _club_id: string; _key: string; _value: boolean }
        Returns: undefined
      }
      bar_shift_overview: {
        Args: { _club_id: string; _token?: string }
        Returns: Json
      }
      bar_special_available: { Args: { _special: string }; Returns: number }
      bar_staff_attendance_log: { Args: { _club_id: string }; Returns: Json }
      bar_staff_can_serve: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      bar_staff_pay_overview: { Args: { _club_id: string }; Returns: Json }
      bar_staff_tip_balances: {
        Args: { _club_id: string; _token?: string }
        Returns: {
          earned: number
          name: string
          paid: number
          remaining: number
          staff_id: string
        }[]
      }
      bar_stock_apply: {
        Args: {
          _clamp?: boolean
          _delta: number
          _item: string
          _purchase_cost_per_unit?: number
          _reason: string
          _sold_item?: string
          _source_id?: string
          _source_table?: string
        }
        Returns: number
      }
      bar_stock_levels_on: {
        Args: { _club_id: string; _date: string }
        Returns: Json
      }
      bar_stock_movement_report: {
        Args: { _club_id: string; _from: string; _to: string }
        Returns: Json
      }
      bar_stock_take_finalise: {
        Args: { _adjust?: boolean; _post?: boolean; _take_id: string }
        Returns: Json
      }
      bar_stock_take_save: {
        Args: { _lines: Json; _notes?: string; _take_id: string }
        Returns: Json
      }
      bar_stock_take_start: {
        Args: { _club_id: string; _date: string }
        Returns: string
      }
      bar_submit_guest_order: {
        Args: {
          _fulfilment: string
          _idempotency_key: string
          _lines: Json
          _location: string
          _note: string
          _tab_id: string
          _token: string
        }
        Returns: Json
      }
      bar_terminal_cart_with_tip: {
        Args: {
          _buyer_name: string
          _code: string
          _lines: Json
          _staff_id: string
          _tip: number
        }
        Returns: Json
      }
      bar_tip_config: { Args: { _club_id: string }; Returns: Json }
      bar_transfer_staff_tips: {
        Args: {
          _amount: number
          _club_id: string
          _from: string
          _reason: string
          _to: string
        }
        Returns: string
      }
      bar_treasurer_allow_tab_today: {
        Args: { _reason?: string; _tab_id: string }
        Returns: undefined
      }
      bar_units_per_sale: {
        Args: {
          _item: Omit<
            Database["public"]["Tables"]["bar_items"]["Row"],
            Database["public"]["Tables"]["bar_items"]["ComputedFields"]
          >
        }
        Returns: number
      }
      bar_unpost_sale_journal: {
        Args: {
          _sale: Omit<
            Database["public"]["Tables"]["bar_visitor_sales"]["Row"],
            Database["public"]["Tables"]["bar_visitor_sales"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      bar_work_shift_status: {
        Args: { _club_id: string; _token?: string }
        Returns: Json
      }
      bill_wifi_monthly: { Args: Record<PropertyKey, never>; Returns: Json }
      booking_event_light_split: {
        Args: { _booking_id: string }
        Returns: string
      }
      booking_notice_data: {
        Args: {
          p_booking: Omit<
            Database["public"]["Tables"]["bookings"]["Row"],
            Database["public"]["Tables"]["bookings"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      booking_peak_late_status: { Args: { _booking_id: string }; Returns: Json }
      booking_permission_slugs: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      booking_visitor_entitled: {
        Args: { p_club_id: string; p_club_member_id: string; p_user_id: string }
        Returns: boolean
      }
      can_access_champ_match: {
        Args: { _match_id: string; _user_id: string }
        Returns: boolean
      }
      can_access_league_fixture: {
        Args: { _fixture_id: string; _user_id: string }
        Returns: boolean
      }
      can_book_for_members: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      can_book_linked_member: {
        Args: { _club_id: string; _club_member_id: string }
        Returns: boolean
      }
      can_browse_invite_directory: {
        Args: { _club_id: string; _tournament_id: string; _uid: string }
        Returns: boolean
      }
      can_comms_part: {
        Args: { _club_id: string; _part: string; _user_id: string }
        Returns: boolean
      }
      can_edit_club_minutes: { Args: { p_club: string }; Returns: boolean }
      can_grant: {
        Args: { _capability: string; _club_id: string; _user_id: string }
        Returns: boolean
      }
      can_host_at_club: {
        Args: { _club: string; _uid: string }
        Returns: boolean
      }
      can_manage_agm: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      can_manage_club_bookings: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      can_manage_club_comms: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      can_manage_club_documents: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      can_manage_club_meetings: { Args: { p_club: string }; Returns: boolean }
      can_manage_family_group: { Args: { _group_id: string }; Returns: boolean }
      can_manage_tournament:
        | { Args: { _tournament_id: string }; Returns: boolean }
        | {
            Args: { _tournament_id: string; _user_id: string }
            Returns: boolean
          }
      can_mark_bells_match: {
        Args: { _match_id: string; _user_id: string }
        Returns: boolean
      }
      can_open_club_door: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      can_operate_device: {
        Args: { _device_id: string; _user_id: string }
        Returns: boolean
      }
      can_read_all_club_documents: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      can_read_club_library_file: { Args: { _path: string }; Returns: boolean }
      can_self_claim_club_admin: {
        Args: { _club_id: string }
        Returns: boolean
      }
      can_sign_club_minutes: { Args: { p_club: string }; Returns: boolean }
      can_use_ai_actions: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      can_use_club_approvals: { Args: { p_club: string }; Returns: boolean }
      can_use_tournament_beta: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      can_view_gateway_fee_defaults: {
        Args: { _user_id: string }
        Returns: boolean
      }
      can_view_member_stats: { Args: { _member_id: string }; Returns: boolean }
      can_view_org: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      can_view_person: { Args: { _person_id: string }; Returns: boolean }
      can_view_person_dob: { Args: { _person_id: string }; Returns: boolean }
      can_view_tournament: {
        Args: { _tournament_id: string; _user_id: string }
        Returns: boolean
      }
      cancel_arrears_plan: { Args: { p_plan_id: string }; Returns: undefined }
      cancel_booking_checked: {
        Args: { _booking_id: string; _reason?: string }
        Returns: Json
      }
      cancel_doubles_pair: {
        Args: { p_pair_id: string; p_token?: string; p_verify?: string }
        Returns: Json
      }
      cancel_member_credit_transfer: {
        Args: { _transfer_id: string }
        Returns: undefined
      }
      cancel_wifi_access: { Args: { _club_member_id: string }; Returns: Json }
      captain_list_unclaimed_teammates: {
        Args: { _club_member_id: string }
        Returns: {
          club_subdomain: string
          email: string
          full_name: string
          league_name: string
          member_id: string
          nsa_number: string
          phone: string
        }[]
      }
      chairman_add_member: {
        Args: { _club_id: string; _details: Json }
        Returns: string
      }
      chairman_automatic_write_allowed: {
        Args: { _op: string; _table: string; cid: string; j: Json; o: Json }
        Returns: boolean
      }
      chairman_banking_setup_change_allowed: {
        Args: { _new: Json; _old: Json; _operation: string; _table: string }
        Returns: boolean
      }
      chairman_ensure_joining_fee: {
        Args: { _member_id: string }
        Returns: Json
      }
      chairman_financial_write_allowed: {
        Args: { _club_id: string }
        Returns: boolean
      }
      chairman_self_entry_context: {
        Args: { _registration: string }
        Returns: string
      }
      champ_actor_member: {
        Args: { p_champ_id: string; p_token: string; p_verify: string }
        Returns: string
      }
      champ_admin_confirm_paid: {
        Args: {
          p_champ_id: string
          p_club_id: string
          p_registration_id: string
        }
        Returns: Json
      }
      champ_apply_paid_registration: {
        Args: { p_payment_ref?: string; p_registration_id: string }
        Returns: Json
      }
      champ_confirm_gender: {
        Args: {
          p_champ_id: string
          p_gender: string
          p_token: string
          p_verify: string
        }
        Returns: string
      }
      champ_daily_schedule_set: {
        Args: {
          p_date?: string
          p_enabled: boolean
          p_released?: boolean
          p_tournament: string
        }
        Returns: Json
      }
      champ_day_changes: {
        Args: { p_changes: Json; p_tournament: string }
        Returns: undefined
      }
      champ_device_complete: {
        Args: {
          p_match: string
          p_result: Json
          p_revision: number
          p_session: string
        }
        Returns: Json
      }
      champ_device_release: {
        Args: { p_match: string; p_session: string }
        Returns: boolean
      }
      champ_device_reserve: {
        Args: { p_match: string; p_owner_label?: string; p_session: string }
        Returns: Json
      }
      champ_device_status: {
        Args: { p_match: string; p_session?: string }
        Returns: Json
      }
      champ_device_sync: {
        Args: {
          p_match: string
          p_revision: number
          p_session: string
          p_state: Json
        }
        Returns: Json
      }
      champ_division_fee_cents: {
        Args: { p_champ_id: string; p_group: number }
        Returns: number
      }
      champ_division_is_doubles: {
        Args: { p_champ_id: string; p_group_number: number }
        Returns: boolean
      }
      champ_entry_fee_cents: { Args: { p_champ_id: string }; Returns: number }
      champ_event_covered_by_other: {
        Args: { p_group: number; p_reg_id: string }
        Returns: boolean
      }
      champ_fee_charge_preview: {
        Args: { p_champ: string }
        Returns: {
          action: string
          amount_cents: number
          charge_key: string
          club_member_id: string
          division: number
          existing_fee_id: string
          existing_paid: boolean
          legacy_fee_id: string
          legacy_paid: boolean
          member_email: string
          member_name: string
          registration_id: string
          shared_email: boolean
        }[]
      }
      champ_fee_line_label: {
        Args: { p_champ_id: string; p_groups: number[]; p_member_id: string }
        Returns: string
      }
      champ_fee_post_charges: {
        Args: { p_champ: string; p_expected_total_cents: number }
        Returns: number
      }
      champ_fee_pricing_json: { Args: { p_champ_id: string }; Returns: Json }
      champ_final_ladder: {
        Args: {
          p_apply?: boolean
          p_champ_id: string
          p_club_id: string
          p_expected?: Json
          p_group: number
          p_order: string[]
        }
        Returns: Json
      }
      champ_fixture_minutes: {
        Args: { _champ: string; _doubles?: boolean; _group: number }
        Returns: number
      }
      champ_group_label: {
        Args: { p_champ_id: string; p_group: number }
        Returns: string
      }
      champ_hold_unentered_payment: {
        Args: { p_amount: number; p_ref: string; p_registration_id: string }
        Returns: string
      }
      champ_is_family_doubles: {
        Args: { p_champ_id: string }
        Returns: boolean
      }
      champ_mark_event_cover: {
        Args: {
          p_group: number
          p_partner_reg_id: string
          p_payer: string
          p_ref: string
          p_via: string
        }
        Returns: undefined
      }
      champ_match_daily_hidden: {
        Args: {
          p_champ: string
          p_date: string
          p_is_bye: boolean
          p_status: string
          p_winner: string
        }
        Returns: boolean
      }
      champ_member_accepted: {
        Args: {
          p_champ_id: string
          p_group_number: number
          p_member_id: string
        }
        Returns: boolean
      }
      champ_member_event_paid: {
        Args: { p_champ_id: string; p_group: number; p_member_id: string }
        Returns: boolean
      }
      champ_member_fee_paid: {
        Args: { p_champ_id: string; p_member_id: string }
        Returns: boolean
      }
      champ_member_fee_settled: {
        Args: { p_champ_id: string; p_member_id: string }
        Returns: boolean
      }
      champ_member_invited: {
        Args: {
          p_champ_id: string
          p_group_number: number
          p_member_id: string
        }
        Returns: boolean
      }
      champ_member_open_fee_ids: {
        Args: { p_champ: string; p_member: string }
        Returns: string[]
      }
      champ_member_total_due_cents: {
        Args: { p_champ_id: string; p_member_id: string }
        Returns: number
      }
      champ_pair_settle: { Args: { p_pair_id: string }; Returns: string }
      champ_pair_sync_partner_categories: {
        Args: { p_pair_id: string }
        Returns: undefined
      }
      champ_pairing_locked: { Args: { p_champ_id: string }; Returns: boolean }
      champ_partner_cover_cents: {
        Args: {
          p_champ_id: string
          p_group: number
          p_partner_member_id: string
        }
        Returns: number
      }
      champ_payment_claim_review: {
        Args: {
          p_action: string
          p_allocations?: Json
          p_claim: string
          p_reason: string
        }
        Returns: undefined
      }
      champ_payment_claim_submit: {
        Args: {
          p_allocations: Json
          p_amount_cents: number
          p_champ: string
          p_method: string
          p_paid_on: string
          p_proof_path: string
          p_reference: string
        }
        Returns: string
      }
      champ_reg_fee_label: { Args: { p_reg_id: string }; Returns: string }
      champ_reg_groups: { Args: { p_choices: number[] }; Returns: number[] }
      champ_reg_own_due_cents: { Args: { p_reg_id: string }; Returns: number }
      champ_reg_own_events: { Args: { p_reg_id: string }; Returns: number }
      champ_registration_fee_breakdown: {
        Args: { p_registration_id: string }
        Returns: Json
      }
      champ_registration_fee_lines: {
        Args: { p_champ: string }
        Returns: {
          amount_cents: number
          charge_key: string
          club_member_id: string
          division: number
          registration_id: string
        }[]
      }
      champ_registration_payable: {
        Args: { p_registration_id: string }
        Returns: string
      }
      champ_result_stage_rule: {
        Args: {
          p_champion_scope: string
          p_has_league_final: boolean
          p_section_count: number
          p_section_number: number
          p_stage: string
          p_stage_label: string
        }
        Returns: string
      }
      champ_set_day_slot: {
        Args: {
          p_court: number
          p_date: string
          p_match: string
          p_time: string
        }
        Returns: undefined
      }
      champ_set_entry_fee_basis: {
        Args: {
          p_basis: string
          p_champ: string
          p_mixed_rule: string
          p_tiers?: Json
        }
        Returns: undefined
      }
      champ_set_final_ladder_mode: {
        Args: { p_champ_id: string; p_club_id: string; p_enabled: boolean }
        Returns: undefined
      }
      champ_shared_group: {
        Args: { p_partner_reg_id: string; p_payer: string }
        Returns: number
      }
      champ_sync_pair_entries: {
        Args: {
          p_a: string
          p_b: string
          p_champ_id: string
          p_group_number: number
        }
        Returns: undefined
      }
      champ_tier_fee_cents: {
        Args: { p_count: number; p_tiers: Json }
        Returns: number
      }
      champ_unavailability_get: {
        Args: { p_champ_id: string; p_token?: string; p_verify?: string }
        Returns: Json
      }
      champ_unavailability_list: {
        Args: { p_champ_id: string }
        Returns: {
          club_member_id: string
          name: string
          time_from: string
          time_to: string
          unavailable_date: string
        }[]
      }
      champ_unavailability_set: {
        Args: {
          p_champ_id: string
          p_date: string
          p_from: string
          p_to: string
          p_token?: string
          p_verify?: string
        }
        Returns: Json
      }
      champ_user_can_act_for_member: {
        Args: { p_member: string; p_user: string }
        Returns: boolean
      }
      charge_bar_to_member: {
        Args: {
          _club_member_id: string
          _lines: Json
          _method?: string
          _secret: string
          _signature?: string
          _source?: string
        }
        Returns: Json
      }
      charge_champ_entries_to_payer: {
        Args: { p_payer_member_id: string; p_registration_ids: string[] }
        Returns: Json
      }
      charge_tournament_entry_to_account: {
        Args: { p_registration_id: string }
        Returns: Json
      }
      charge_visitor_booking_fee: {
        Args: { p_booking_id: string }
        Returns: boolean
      }
      check_ledger_integrity: {
        Args: { p_club_id?: string }
        Returns: {
          bank_balance: number
          club_id: string
          club_name: string
          debtors_balance: number
          debtors_is_credit: boolean
          imbalance: number
          total_credit: number
          total_debit: number
          total_income: number
        }[]
      }
      check_member_duplicate_hint: {
        Args: {
          _club_id: string
          _email?: string
          _name?: string
          _phone?: string
        }
        Returns: {
          is_claimed: boolean
          masked_email: string
          masked_name: string
          match_kind: string
        }[]
      }
      claim_champ_fixture_wa_notices: {
        Args: { p_champ_id: string }
        Returns: Json
      }
      claim_email_outbox_batch: {
        Args: { p_lease_seconds?: number; p_limit?: number }
        Returns: {
          attempts: number
          body: string
          cc_emails: string[] | null
          club_id: string
          club_member_id: string | null
          created_at: string
          created_by: string | null
          cta_label: string | null
          id: string
          kind: string
          last_error: string | null
          recipient_email: string
          recipient_name: string | null
          ref_id: string | null
          scheduled_for: string
          sent_at: string | null
          status: string
          subject: string
          updated_at: string
          url: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "email_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_member_activation: { Args: { _token: string }; Returns: Json }
      claim_member_by_league_number: {
        Args: {
          _club_id?: string
          _club_member_id: string
          _club_member_number?: string
          _email: string
          _league_number: string
          _phone?: string
        }
        Returns: string
      }
      claim_unclaimed_membership: {
        Args: { _member_id: string }
        Returns: Json
      }
      classify_champ_result_stage: {
        Args: { p_match_id: string }
        Returns: string
      }
      clear_gobook_booking_locally: {
        Args: { _booking_id: string }
        Returns: Json
      }
      club_accepts_membership_applications: {
        Args: { _club_id: string }
        Returns: boolean
      }
      club_affiliate_member_to_association: {
        Args: {
          _association_id: string
          _club_id: string
          _club_member_id: string
          _league_id?: string
          _submit?: boolean
        }
        Returns: Json
      }
      club_arrival_today: { Args: { _club_id: string }; Returns: Json }
      club_association_statement: {
        Args: { _club_id: string; _season_year: number }
        Returns: {
          amount: number
          association_name: string
          association_tenant_id: string
          basis: string
          due_day: number
          due_month: number
          fee_item_id: string
          label: string
          total_pending: number
          total_submitted: number
          units_pending: number
          units_submitted: number
        }[]
      }
      club_bookable_visitors: {
        Args: { p_club_id: string }
        Returns: {
          home_club_name: string
          member_id: string
          name: string
        }[]
      }
      club_booking_maintenance: { Args: { _club_id: string }; Returns: string }
      club_cancel_subscription: {
        Args: { _club_id: string; _reason?: string }
        Returns: Json
      }
      club_document_member_visible: {
        Args: { _doc_id: string }
        Returns: boolean
      }
      club_fee_age_check: {
        Args: { p_club_id: string }
        Returns: {
          age: number
          category_name: string
          member_id: string
          member_name: string
          member_number: string
          min_age: number
          under_age: number
        }[]
      }
      club_fee_age_move_set_ignored: {
        Args: { p_club_id: string; p_ignored: boolean; p_member_id: string }
        Returns: undefined
      }
      club_fee_age_moves: {
        Args: { p_club_id: string }
        Returns: {
          age_at_renewal: number
          from_category: string
          from_category_id: string
          member_id: string
          member_name: string
          member_number: string
          renewal_date: string
          to_category: string
          to_category_id: string
          trigger_age: number
        }[]
      }
      club_fee_age_moves_approve: {
        Args: { p_club_id: string; p_member_ids: string[] }
        Returns: number
      }
      club_fee_age_moves_approve_targets: {
        Args: { p_club_id: string; p_moves: Json }
        Returns: number
      }
      club_fee_age_moves_ignored: {
        Args: { p_club_id: string }
        Returns: {
          from_category: string
          ignored_at: string
          member_id: string
          member_name: string
          member_number: string
        }[]
      }
      club_financial_access: { Args: { _club_id: string }; Returns: Json }
      club_gateway_fee_percent: {
        Args: { _club_id: string; _method?: string }
        Returns: number
      }
      club_gateway_fee_rule: {
        Args: { _club_id: string; _method?: string }
        Returns: Record<string, unknown>
      }
      club_has_capability: {
        Args: { _capability: string; _club_id: string }
        Returns: boolean
      }
      club_has_chairman: { Args: { _club_id: string }; Returns: boolean }
      club_has_no_admin: { Args: { _club_id: string }; Returns: boolean }
      club_ledger_audit_trail: {
        Args: { p_club_id: string }
        Returns: {
          actor_name: string
          changed_at: string
          club_member_id: string
          entry_id: string
          journal_ref: string
          kind: string
          new_data: Json
          note: string
          row_data: Json
        }[]
      }
      club_member_activity: {
        Args: { _club_id: string }
        Returns: {
          club_member_id: string
          has_external: boolean
          results: number
        }[]
      }
      club_member_email_id_conflict: {
        Args: {
          _club_id: string
          _email: string
          _exclude_member_id?: string
          _id_number: string
        }
        Returns: boolean
      }
      club_member_id_number_taken: {
        Args: {
          _club_id: string
          _exclude_member_id?: string
          _id_number: string
        }
        Returns: boolean
      }
      club_member_private_fields: {
        Args: { _club_id: string }
        Returns: {
          address: string
          id_number: string
          member_id: string
        }[]
      }
      club_national_body_statement: {
        Args: { _club_id: string; _season_year: number }
        Returns: {
          amount: number
          basis: string
          due_day: number
          due_month: number
          fee_id: string
          label: string
          organisation_id: string
          organisation_name: string
          total: number
          units: number
        }[]
      }
      club_new_perms_on: { Args: { _club_id: string }; Returns: boolean }
      club_offline_devices: {
        Args: { _club_id: string }
        Returns: {
          is_main_door: boolean
          label: string
          offline_since: string
        }[]
      }
      club_peak_window: {
        Args: {
          _club: Omit<
            Database["public"]["Tables"]["clubs"]["Row"],
            Database["public"]["Tables"]["clubs"]["ComputedFields"]
          >
          _date: string
        }
        Returns: Record<string, unknown>
      }
      club_permission_review: { Args: { p_club_id: string }; Returns: Json }
      club_ranked_match_counts: {
        Args: { _club_id: string }
        Returns: {
          matches: number
          member_id: string
        }[]
      }
      club_rating_proposal_decide: {
        Args: { _approve: boolean; _proposal: string }
        Returns: Json
      }
      club_recent_competition_activity: {
        Args: { _club_id: string }
        Returns: {
          club_member_id: string
          last_played: string
          results: number
        }[]
      }
      club_set_member_fee_categories: {
        Args: { p_changes: Json; p_club_id: string }
        Returns: number
      }
      club_squashhub_lighting: { Args: { _club_id: string }; Returns: boolean }
      club_structure_associations: {
        Args: { _club_id: string }
        Returns: {
          junior: boolean
          name: string
          org_id: string
          subdomain: string
          tenant_id: string
        }[]
      }
      club_submit_association_roster: {
        Args: {
          _association_id: string
          _club_id: string
          _season_year?: number
        }
        Returns: {
          players: number
          teams: number
        }[]
      }
      copy_league_season_teams: {
        Args: { p_season_id: string }
        Returns: number
      }
      correct_tournament_result: {
        Args: {
          p_expected_updated_at: string
          p_games: Json
          p_match_id: string
          p_preview?: boolean
          p_reason?: string
        }
        Returns: Json
      }
      count_member_duplicate_hints: {
        Args: { _club_id: string; _name: string; _phone: string }
        Returns: number
      }
      court_display_board: { Args: { _token: string }; Returns: Json }
      create_decided_swiss_game:
        | {
            Args: {
              p_a: string
              p_b: string
              p_group: number
              p_round: number
              p_tid: string
            }
            Returns: string
          }
        | {
            Args: {
              p_a: string
              p_b: string
              p_group: number
              p_round: number
              p_rr_finish_block?: boolean
              p_tid: string
            }
            Returns: string
          }
      create_family_doubles_pair: {
        Args: {
          p_champ_id: string
          p_group_number: number
          p_member_a: string
          p_member_b: string
          p_token?: string
          p_verify?: string
        }
        Returns: Json
      }
      create_league_season: {
        Args: {
          p_association_id: string
          p_copy_teams?: boolean
          p_ends_on?: string
          p_label?: string
          p_make_current?: boolean
          p_season_year: number
          p_starts_on?: string
        }
        Returns: string
      }
      create_subscription_adjustment_invoice: {
        Args: {
          _amount: number
          _club_id: string
          _flag_id?: string
          _member_count: number
          _note?: string
        }
        Returns: string
      }
      current_verified_email: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      decide_recurring_transaction: {
        Args: {
          _amount?: number
          _approve: boolean
          _date?: string
          _expected_due: string
          _id: string
        }
        Returns: string
      }
      default_member_number_prefix: {
        Args: { _name: string; _subdomain: string }
        Returns: string
      }
      delete_league_round_cascade: {
        Args: { _round_id: string }
        Returns: Json
      }
      delete_renewal_invoice_batch: {
        Args: { p_batch_id: string }
        Returns: Json
      }
      delete_tournament_draw: { Args: { p_champ_id: string }; Returns: Json }
      diamond_seed_doubles_for_tie: {
        Args: { p_champ: string; p_prefix: string }
        Returns: undefined
      }
      dismiss_champ_fixture_draw_notices: {
        Args: { p_champ_id: string; p_match_ids: string[] }
        Returns: number
      }
      dismiss_duplicate_pair: {
        Args: { _a: string; _b: string; _reason?: string }
        Returns: undefined
      }
      early_payment_bonus_catch_up: { Args: { _club: string }; Returns: number }
      early_payment_bonus_grant: { Args: { _fee: string }; Returns: string }
      early_payment_bonus_list: {
        Args: { _club: string; _season: number }
        Returns: {
          amount: number
          fee_amount: number
          fee_label: string
          granted_at: string
          id: string
          member_name: string
          percent: number
          reversed_at: string
        }[]
      }
      early_payment_bonus_reverse: { Args: { _fee: string }; Returns: string }
      early_payment_bonus_set: {
        Args: {
          _club: string
          _enabled: boolean
          _pay_by: string
          _percent: number
          _season_year: number
        }
        Returns: Json
      }
      early_payment_bonus_settings: { Args: { _club: string }; Returns: Json }
      ensure_invite_short_code: { Args: { p_token: string }; Returns: string }
      ensure_office_role_templates: {
        Args: { p_club_id: string }
        Returns: undefined
      }
      ensure_platform_association_for_league: {
        Args: { _association_id: string }
        Returns: string
      }
      ensure_tournament_entry_fee: {
        Args: { p_registration_id: string }
        Returns: string
      }
      ensure_tournament_invite_tokens: {
        Args: { p_champ_id: string }
        Returns: {
          club_member_id: string
          invite_token: string
          registration_id: string
        }[]
      }
      event_guest_add: {
        Args: { _event_id: string; _member_id: string }
        Returns: Json
      }
      event_guest_invite_status: { Args: { _event_id: string }; Returns: Json }
      event_guest_remove: { Args: { _guest_id: string }; Returns: undefined }
      event_guest_search: {
        Args: { _club_id: string; _q: string }
        Returns: {
          club_name: string
          member_id: string
          name: string
        }[]
      }
      event_invitation_reply: {
        Args: { p_response?: string; p_subdomain?: string; p_token: string }
        Returns: Json
      }
      event_lights_attendance: { Args: { _instance_id: string }; Returns: Json }
      event_lights_pending: { Args: { _club_id: string }; Returns: Json }
      event_lights_settle: {
        Args: {
          _attended: string[]
          _attended_guests?: string[]
          _instance_id: string
        }
        Returns: Json
      }
      existing_member_signup_status: {
        Args: { _club_id: string; _email: string }
        Returns: string
      }
      family_activate_approved: {
        Args: { _family_member_id: string }
        Returns: boolean
      }
      family_add_member: {
        Args: {
          _email: string
          _existing_member_id: string
          _name: string
          _phone: string
          _primary_member_id: string
          _relationship: string
        }
        Returns: string
      }
      family_admin_link: {
        Args: {
          _category_id?: string
          _member_id: string
          _primary_member_id: string
          _relationship: string
        }
        Returns: string
      }
      family_admin_unlink: {
        Args: { _family_member_id: string }
        Returns: undefined
      }
      family_remove_member: {
        Args: { _family_member_id: string; _standard_category_id?: string }
        Returns: undefined
      }
      family_request_review_context: {
        Args: { _family_member_id: string }
        Returns: Json
      }
      family_resolve_category_change: {
        Args: { _approve: boolean; _family_member_id: string }
        Returns: undefined
      }
      family_respond_invite: {
        Args: { _accept: boolean; _family_member_id: string }
        Returns: boolean
      }
      family_review_addition: {
        Args: { _approve: boolean; _family_member_id: string }
        Returns: boolean
      }
      family_set_billing_mode: {
        Args: { _club_id: string; _mode: string }
        Returns: undefined
      }
      federation_can_manage_org: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      federation_create_workspace: {
        Args: { _org_id: string; _subdomain: string }
        Returns: string
      }
      federation_is_senior_parent: {
        Args: { _org_id: string }
        Returns: boolean
      }
      federation_move_club: {
        Args: { _club_id: string; _new_parent_org: string }
        Returns: Json
      }
      federation_org_tenant: { Args: { _org_id: string }; Returns: string }
      federation_tenant_org: { Args: { _tenant_id: string }; Returns: string }
      finance_decide_member_transaction: {
        Args: { _approve: boolean; _reason?: string; _tx_id: string }
        Returns: Json
      }
      find_existing_club_member: {
        Args: {
          _club_id: string
          _email?: string
          _id_number?: string
          _league_number?: string
          _name?: string
          _phone?: string
        }
        Returns: {
          club_member_number: string
          is_claimed: boolean
          match_kind: string
          member_id: string
          member_name: string
        }[]
      }
      find_unclaimed_memberships: {
        Args: Record<PropertyKey, never>
        Returns: {
          club_id: string
          club_member_number: string
          club_name: string
          club_slug: string
          league_numbers: string
          match_reason: string
          member_id: string
          member_name: string
        }[]
      }
      fixture_opponent_contacts_for_member: {
        Args: { p_fixture_id: string; p_kind: string; p_recipient: string }
        Returns: {
          guardian_name: string
          is_guardian: boolean
          member_id: string
          phone: string
        }[]
      }
      free_lights_can_manage: { Args: { _club: string }; Returns: boolean }
      free_lights_member_status: { Args: { _member: string }; Returns: Json }
      free_lights_set_category: {
        Args: { _category: string; _free: boolean }
        Returns: boolean
      }
      free_lights_set_club: {
        Args: { _club: string; _office_bearers: boolean; _shared_mode: string }
        Returns: Json
      }
      free_lights_set_limit: {
        Args: { _limit: number; _member: string }
        Returns: Json
      }
      free_lights_set_member: {
        Args: { _member: string; _override: boolean }
        Returns: Json
      }
      free_lights_sponsor: {
        Args: { _charge_ids: string[]; _session: string }
        Returns: Json
      }
      free_lights_usage: {
        Args: { _club: string; _from: string; _to: string }
        Returns: {
          amount: number
          club_member_id: string
          member_name: string
          minutes: number
          sessions: number
        }[]
      }
      generate_all_clubs_renewal_invoices: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      generate_club_association_invoice: {
        Args: { _club_id: string; _season_year: number }
        Returns: {
          invoice_id: string
          invoice_number: string
          line_count: number
          total: number
        }[]
      }
      generate_club_whatsapp_invoice: {
        Args: { _club_id: string; _period_start: string }
        Returns: string
      }
      generate_member_renewal_invoices: {
        Args: {
          p_category_ids?: string[]
          p_club_id: string
          p_league_assoc_ids?: string[]
          p_national_body_ids?: string[]
        }
        Returns: Json
      }
      get_bar_guest_tab: {
        Args: { _tab_id: string; _token: string }
        Returns: Json
      }
      get_bar_pin_status: { Args: { _club_member_id: string }; Returns: Json }
      get_bells_participant_min: {
        Args: { _member_ids: string[] }
        Returns: {
          club_id: string
          id: string
          name: string
          user_id: string
        }[]
      }
      get_champ_host: {
        Args: { _champ_id: string }
        Returns: {
          club_name: string
          subdomain: string
        }[]
      }
      get_champ_signup_status: {
        Args: { _champ_id: string }
        Returns: {
          club_member_id: string
          has_account: boolean
          has_signed_in: boolean
        }[]
      }
      get_club_analytics:
        | { Args: { days_back?: number }; Returns: Json }
        | { Args: { days_back?: number; p_club_id?: string }; Returns: Json }
      get_club_bank_details: {
        Args: { _club_id: string }
        Returns: {
          bank_account_name: string
          bank_account_number: string
          bank_branch_code: string
          bank_name: string
          bank_reference: string
        }[]
      }
      get_club_delegates_public: {
        Args: { _club_id: string }
        Returns: {
          email: string
          id: string
          name: string
          phone: string
        }[]
      }
      get_club_is_junior_body: { Args: { _club_id: string }; Returns: boolean }
      get_club_join_fees: {
        Args: { _club_id: string }
        Returns: {
          abbreviation: string
          active: boolean
          billing_period: string
          body_name: string
          club_id: string
          due_day: number
          fee_annual: number
          fee_class: string
          fee_due_month: number
          fee_payable_to: string
          fee_type: string
          id: string
          pro_rate: boolean
        }[]
      }
      get_club_member_config: {
        Args: { _club_id: string }
        Returns: {
          access_control_type: string
          bank_account_name: string
          bank_account_number: string
          bank_branch_code: string
          bank_name: string
          bank_reference: string
          ble_fallback_enabled: boolean
          club_id: string
          relay_device_type: string
          shelly_ble_control_password: string
          shelly_door_ble_mac: string
          shelly_door_channel: number
          shelly_door_pulse_ms: number
        }[]
      }
      get_club_member_count: { Args: { _club_id: string }; Returns: number }
      get_club_membership_rules_for_member: {
        Args: { _club_id: string }
        Returns: {
          acceptance_statement: string
          current_version: number
          documents: Json
          require_acceptance: boolean
          rules_text: string
        }[]
      }
      get_club_office_bearers_public: {
        Args: { _club_id: string }
        Returns: {
          id: string
          name: string
          office: string
        }[]
      }
      get_club_public_fees: {
        Args: { _club_id: string }
        Returns: {
          annual_fee: number
          billing_period: string
          description: string
          fee_class: string
          id: string
          name: string
          sort_order: number
        }[]
      }
      get_club_public_membership_rules: {
        Args: { _club_id: string }
        Returns: {
          acceptance_statement: string
          current_version: number
          documents: Json
          rules_text: string
        }[]
      }
      get_club_whatsapp_usage: {
        Args: { _club_id: string; _period_end: string; _period_start: string }
        Returns: {
          marketing_count: number
          message_count: number
          service_count: number
          subtotal: number
          utility_count: number
        }[]
      }
      get_club_wifi: {
        Args: { _club_id: string }
        Returns: {
          hidden: boolean
          notes: string
          password: string
          security: string
          ssid: string
        }[]
      }
      get_clubs_with_admins: {
        Args: Record<PropertyKey, never>
        Returns: {
          club_id: string
        }[]
      }
      get_contact_sharing: { Args: { p_member_id: string }; Returns: Json }
      get_doubles_pairing_state: {
        Args: { p_champ_id: string; p_token?: string; p_verify?: string }
        Returns: Json
      }
      get_fixture_opponent_contacts: {
        Args: { p_fixture_id: string; p_kind: string }
        Returns: {
          guardian_name: string
          is_guardian: boolean
          member_id: string
          name: string
          phone: string
        }[]
      }
      get_head_to_head: {
        Args: { limit_count?: number; target_user_id: string }
        Returns: {
          avg_duration_min: number
          last_match_date: string
          losses: number
          matches: number
          opponent_id: string
          opponent_name: string
          points_against: number
          points_for: number
          sets_against: number
          sets_for: number
          win_rate: number
          wins: number
        }[]
      }
      get_head_to_head_by_member: {
        Args: { limit_count?: number; target_member_id: string }
        Returns: {
          avg_duration_min: number
          last_match_date: string
          losses: number
          matches: number
          opponent_id: string
          opponent_name: string
          points_against: number
          points_for: number
          sets_against: number
          sets_for: number
          win_rate: number
          wins: number
        }[]
      }
      get_match_of_the_week:
        | {
            Args: Record<PropertyKey, never>
            Returns: {
              closeness_score: number
              game_scores: string
              match_date: string
              match_id: string
              player_a: string
              player_a_member_id: string
              player_a_name: string
              player_b: string
              player_b_member_id: string
              player_b_name: string
              score: string
              winner_id: string
              winner_member_id: string
            }[]
          }
        | {
            Args: { p_club_id?: string }
            Returns: {
              closeness_score: number
              game_scores: string
              match_date: string
              match_id: string
              player_a: string
              player_a_member_id: string
              player_a_name: string
              player_b: string
              player_b_member_id: string
              player_b_name: string
              score: string
              winner_id: string
              winner_member_id: string
            }[]
          }
      get_member_match_history: {
        Args: {
          _category?: string
          _member_id: string
          _opponent_member_id?: string
          _season_year?: number
        }
        Returns: {
          category: string
          event_label: string
          match_id: string
          opponent_member_id: string
          opponent_name: string
          opponent2_member_id: string
          opponent2_name: string
          partner_member_id: string
          partner_name: string
          played_on: string
          score: string
          season_year: number
          source: string
          won: boolean
        }[]
      }
      get_member_stat_seasons: {
        Args: { _member_id: string }
        Returns: {
          season_year: number
        }[]
      }
      get_member_stat_seasons_cached: {
        Args: { _member_id: string }
        Returns: {
          season_year: number
        }[]
      }
      get_member_stats_cached: {
        Args: { _member_id: string; _season_year?: number }
        Returns: {
          category: string
          computed_at: string
          lost: number
          played: number
          won: number
        }[]
      }
      get_member_stats_summary: {
        Args: { _member_id: string; _season_year?: number }
        Returns: {
          category: string
          lost: number
          played: number
          won: number
        }[]
      }
      get_my_application_progress: {
        Args: { _club_member_id: string }
        Returns: Json
      }
      get_next_member_number: { Args: { _club_id: string }; Returns: string }
      get_or_create_venue_qr_code: {
        Args: { _club_id: string }
        Returns: string
      }
      get_personal_analytics:
        | {
            Args: { days_back?: number; target_user_id: string }
            Returns: Json
          }
        | {
            Args: {
              days_back?: number
              p_club_id?: string
              target_user_id: string
            }
            Returns: Json
          }
      get_public_club_by_subdomain: {
        Args: { _subdomain: string }
        Returns: {
          address: string
          chairman_member_id: string
          club_captain_member_id: string
          created_at: string
          email: string
          id: string
          logo_url: string
          name: string
          nsa_club_id: string
          phone: string
          secretary_member_id: string
          show_delegates_on_landing: boolean
          subdomain: string
          tenant_type: string
          treasurer_member_id: string
          visitor_home_clubs_enabled: boolean
        }[]
      }
      get_sla_prompt_state: { Args: { _club_id: string }; Returns: Json }
      get_squash_totals: { Args: { target_user_id: string }; Returns: Json }
      get_squash_totals_by_member: {
        Args: { target_member_id: string }
        Returns: Json
      }
      get_team_captain_codes: {
        Args: { _team_codes: string[] }
        Returns: {
          captain_code: string
          captain_member_id: string
          team_code: string
        }[]
      }
      get_tournament_invite: { Args: { p_token: string }; Returns: Json }
      get_tournament_invite_base: { Args: { p_token: string }; Returns: Json }
      get_tournament_invite_preview: {
        Args: { p_champ_id: string }
        Returns: Json
      }
      get_wifi_access_status: {
        Args: { _club_member_id: string }
        Returns: {
          active: boolean
          auto_renew: boolean
          charge_enabled: boolean
          current_period_end: string
          has_access: boolean
          monthly_fee: number
          unpaid_amount: number
          wifi_enabled: boolean
        }[]
      }
      has_active_visitor_pass: {
        Args: { p_club_member_id: string }
        Returns: boolean
      }
      has_cap: {
        Args: { _capability: string; _club_id: string; _user_id: string }
        Returns: boolean
      }
      has_club_permission: {
        Args: { _club_id: string; _slug: string; _user_id: string }
        Returns: boolean
      }
      has_org_role: {
        Args: {
          _org_id: string
          _role: Database["public"]["Enums"]["org_admin_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_wifi_access: { Args: { _club_member_id: string }; Returns: boolean }
      help_center_apply_case_action: {
        Args: {
          p_action: string
          p_actor_user_id: string
          p_event_id: string
          p_expected_revision: number
          p_idempotency_key: string
          p_message?: string
          p_request_hash: string
          p_target_status?: string
        }
        Returns: Json
      }
      help_center_case_context_messages: {
        Args: { p_ticket: string }
        Returns: {
          author_role: string
          body: string
          created_at: string
        }[]
      }
      help_center_case_context_thread: {
        Args: { p_ticket: string }
        Returns: {
          created_at: string
          status: string
          subject: string
          ticket_id: string
          updated_at: string
        }[]
      }
      help_center_delivery_mode: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      help_center_enqueue: {
        Args: {
          p_created: string
          p_status: string
          p_ticket: string
          p_type: string
          p_updated: string
        }
        Returns: undefined
      }
      help_center_hold_backlog: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      help_center_initial_sync: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      help_center_outbox_claim: {
        Args: { p_lease_seconds?: number; p_limit?: number }
        Returns: {
          attempts: number
          correlation_id: string
          dead_at: string | null
          delivered_at: string | null
          enqueued_at: string
          event_id: string
          event_type: string
          held_at: string | null
          hold_reason: string | null
          id: number
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          revision: number
          status: string
          ticket_created_at: string
          ticket_id: string
          ticket_updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "help_center_ticket_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      help_center_outbox_disarm: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      help_center_outbox_result: {
        Args: {
          p_error?: string
          p_id: number
          p_max_attempts?: number
          p_ok: boolean
        }
        Returns: undefined
      }
      help_center_outbox_wake: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      help_center_pilot_enqueue: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      help_center_resolve_platform_operator: {
        Args: { p_email: string }
        Returns: string
      }
      help_center_set_delivery_mode: {
        Args: { p_mode: string }
        Returns: string
      }
      help_center_verify_dispatch: {
        Args: { p_token: string }
        Returns: boolean
      }
      import_league_fee_invoices: {
        Args: {
          p_association_id: string
          p_club_id: string
          p_due: string
          p_rows: Json
          p_season: number
        }
        Returns: Json
      }
      income_statement_sale_costs: {
        Args: { _club: string; _from: string; _to: string }
        Returns: {
          cogs: number
          division: string
          uncosted_lines: number
        }[]
      }
      invite_change_payment_method: {
        Args: { p_token: string; p_verify: string }
        Returns: Json
      }
      invite_payment_options: { Args: { p_token: string }; Returns: Json }
      invite_settle_entry: {
        Args: { p_method: string; p_token: string; p_verify: string }
        Returns: Json
      }
      invite_verification_kind: {
        Args: { p_member_id: string }
        Returns: string
      }
      invite_verification_ok: {
        Args: { p_member_id: string; p_verify: string }
        Returns: boolean
      }
      is_association_admin: {
        Args: { _tenant_id: string; _user_id: string }
        Returns: boolean
      }
      is_bells_participant_member: {
        Args: { _member_id: string }
        Returns: boolean
      }
      is_club_admin: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      is_club_admin_or_permitted: {
        Args: { _club_id: string; _permission: string; _user_id: string }
        Returns: boolean
      }
      is_club_applicant: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      is_club_captain: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      is_club_chairman: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      is_club_chairman_strict: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      is_club_finance_part_writer: {
        Args: { _club_id: string; _parts: string[]; _user_id: string }
        Returns: boolean
      }
      is_club_finance_writer: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      is_club_league_player: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      is_club_mate: {
        Args: { _other_user_id: string; _user_id: string }
        Returns: boolean
      }
      is_club_member: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      is_club_member_manager: {
        Args: { _club_id: string; _target_user: string; _user_id: string }
        Returns: boolean
      }
      is_club_secrets_admin: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      is_committee_at_active_club: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_league_captain: {
        Args: { _league_id: string; _user_id: string }
        Returns: boolean
      }
      is_league_fixture_club_member: {
        Args: { _fixture_id: string; _uid: string }
        Returns: boolean
      }
      is_member_eligible_for_tournament: {
        Args: { _club_member_id: string; _tournament_id: string }
        Returns: boolean
      }
      is_member_owner: { Args: { _member_id: string }; Returns: boolean }
      is_membership_fee_type: { Args: { p_type: string }; Returns: boolean }
      is_national_admin: { Args: { _user_id: string }; Returns: boolean }
      is_person_self: { Args: { _person_id: string }; Returns: boolean }
      is_platform_admin: { Args: { _user_id: string }; Returns: boolean }
      is_platform_association_admin: {
        Args: { _platform_association_id: string; _user_id: string }
        Returns: boolean
      }
      is_public_club_document: { Args: { _path: string }; Returns: boolean }
      is_rankable_member: { Args: { _member_id: string }; Returns: boolean }
      issue_event_guest_invitation_link: {
        Args: { p_guest_id: string; p_instance_id: string }
        Returns: Json
      }
      issue_event_invitation_link: {
        Args: {
          p_club_id: string
          p_club_member_id: string
          p_event_id: string
          p_instance_id: string
        }
        Returns: Json
      }
      issue_member_activation_token: {
        Args: {
          _campaign_id?: string
          _club_member_id: string
          _days?: number
          _issued_by?: string
        }
        Returns: string
      }
      issue_member_invoice: { Args: { _fee_payment_id: string }; Returns: Json }
      join_club_event: {
        Args: {
          _club_member_id: string
          _event_id: string
          p_club_id?: string
          p_instance_id?: string
          p_response?: string
          p_sync_secret?: string
        }
        Returns: string
      }
      join_club_request: { Args: { p_club_id: string }; Returns: string }
      journal_read_club_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      junior_body_confirm_list: {
        Args: { p_confirmed: boolean; p_org: string }
        Returns: undefined
      }
      junior_consent_decide: {
        Args: { p_approve: boolean; p_name: string; p_token: string }
        Returns: Json
      }
      junior_consent_resend: { Args: { p_request_id: string }; Returns: Json }
      junior_consent_view: { Args: { p_token: string }; Returns: Json }
      junior_contacts_for: {
        Args: { _org_id: string }
        Returns: {
          email: string
          member_id: string
          parent_email: string
          parent_name: string
          parent_phone: string
          phone: string
        }[]
      }
      junior_create_club: {
        Args: { _name: string; _provincial_id: string; _town?: string }
        Returns: string
      }
      junior_dob_due: {
        Args: Record<PropertyKey, never>
        Returns: {
          club_id: string
          club_member_id: string
          club_name: string
          email: string
          name: string
          next_round: number
          person_id: string
          phone: string
          subdomain: string
          user_id: string
        }[]
      }
      junior_dob_issue_link: {
        Args: { _club_id: string; _club_member_id: string; _person_id: string }
        Returns: string
      }
      junior_dob_link_info: {
        Args: { _token: string }
        Returns: {
          club_name: string
          first_name: string
          status: string
        }[]
      }
      junior_dob_submit: {
        Args: { _dob: string; _token: string }
        Returns: string
      }
      junior_family_invite_child_login: {
        Args: { p_child: string; p_email: string; p_token: string }
        Returns: Json
      }
      junior_family_invite_link_login: {
        Args: { p_token: string }
        Returns: Json
      }
      junior_family_invite_missing_club: {
        Args: {
          p_child: string
          p_club_name: string
          p_token: string
          p_town: string
        }
        Returns: Json
      }
      junior_family_invite_register: {
        Args: {
          p_address: string
          p_child: string
          p_club_id: string
          p_consent: boolean
          p_dob: string
          p_gender: string
          p_name: string
          p_parent_email: string
          p_parent_name: string
          p_parent_phone: string
          p_signed_name: string
          p_token: string
        }
        Returns: Json
      }
      junior_family_invite_view: { Args: { p_token: string }; Returns: Json }
      junior_join_claim: {
        Args: {
          p_address: string
          p_consent: boolean
          p_dob: string
          p_filled_by: string
          p_id_number: string
          p_member_id: string
          p_nsa_number: string
          p_parent_email: string
          p_parent_name: string
          p_parent_phone: string
          p_token: string
        }
        Returns: Json
      }
      junior_join_context: { Args: { p_token: string }; Returns: Json }
      junior_join_find_member: {
        Args: { p_club_id: string; p_query: string; p_token: string }
        Returns: Json
      }
      junior_join_missing_club: {
        Args: {
          p_club_name: string
          p_contact_email?: string
          p_contact_name: string
          p_contact_phone: string
          p_token: string
          p_town: string
        }
        Returns: Json
      }
      junior_join_register: {
        Args: {
          p_address: string
          p_club_id: string
          p_consent: boolean
          p_dob: string
          p_email: string
          p_filled_by: string
          p_gender: string
          p_id_number: string
          p_kind: string
          p_name: string
          p_nsa_number: string
          p_parent_email: string
          p_parent_name: string
          p_parent_phone: string
          p_phone: string
          p_skill_level: string
          p_token: string
        }
        Returns: Json
      }
      junior_leader_add: {
        Args: {
          p_email: string
          p_home_club_id?: string
          p_name?: string
          p_org: string
          p_phone?: string
        }
        Returns: Json
      }
      junior_leader_remove: {
        Args: { p_member_id: string; p_org: string }
        Returns: undefined
      }
      junior_leaders_list: { Args: { p_org: string }; Returns: Json }
      junior_link_create: { Args: { p_org: string }; Returns: string }
      junior_link_revoke: { Args: { p_org: string }; Returns: undefined }
      junior_move_org: {
        Args: { _child_org_id: string; _to_provincial_id: string }
        Returns: undefined
      }
      junior_ratings_for: {
        Args: { _org_id: string }
        Returns: {
          fetched_at: string
          matches_all_time: number
          member_id: string
          rating: number
          rating_confidence: number
        }[]
      }
      junior_reg_decide: {
        Args: { p_approve: boolean; p_reason?: string; p_request_id: string }
        Returns: Json
      }
      junior_reg_list: { Args: { p_org: string }; Returns: Json }
      junior_remove_org: {
        Args: { _child_org_id: string; _provincial_id: string }
        Returns: undefined
      }
      junior_squads_for: {
        Args: { _club_id?: string; _org_id?: string }
        Returns: {
          age: number
          age_group: string
          age_source: string
          auto_age_group: string
          auto_gender_group: string
          club_id: string
          club_name: string
          gender_group: string
          has_person: boolean
          junior_player: boolean
          junior_source: string
          member_id: string
          moved: boolean
          name: string
        }[]
      }
      junior_state_for_member: {
        Args: { _member_id: string }
        Returns: {
          admin_state: string
          has_person: boolean
          is_on: boolean
          removed: boolean
          source: string
        }[]
      }
      junior_workspace_body: { Args: { p_club_id: string }; Returns: Json }
      ladder_add_unranked: {
        Args: { _club_id: string; _member_id: string; _position?: number }
        Returns: number
      }
      ladder_admin_set_ranked: {
        Args: {
          _club_id: string
          _member_id: string
          _position?: number
          _ranked: boolean
        }
        Returns: number
      }
      ladder_move_apply_now: {
        Args: {
          _club_id: string
          _loser_member_id: string
          _movement?: string
          _winner_member_id: string
        }
        Returns: boolean
      }
      ladder_pyramid_row: {
        Args: { _position: number; _row_sizes?: Json }
        Returns: number
      }
      ladder_rating_after_result: {
        Args: {
          _club_id: string
          _loser: string
          _source: string
          _source_id: string
          _winner: string
        }
        Returns: undefined
      }
      ladder_redo_start_ratings: { Args: { _club_id: string }; Returns: number }
      ladder_seed_ratings: { Args: { _club_id: string }; Returns: number }
      league_apply_team_penalty: {
        Args: {
          _association_id: string
          _effective_date?: string
          _fixture_id?: string
          _points: number
          _reason: string
          _rule_id: string
          _season_id?: string
          _team_code: string
        }
        Returns: string
      }
      league_penalty_rule_save: {
        Args: {
          _association_id: string
          _default_points: number
          _description: string
          _is_active: boolean
          _name: string
          _rule_id: string
        }
        Returns: string
      }
      league_reverse_team_penalty: {
        Args: { _penalty_id: string; _reason: string }
        Returns: undefined
      }
      league_set_ladder_rule: {
        Args: { p_affects: boolean; p_league_id: string; p_timing: string }
        Returns: undefined
      }
      leave_club_event: {
        Args: {
          _club_member_id: string
          _event_id: string
          p_club_id?: string
          p_sync_secret?: string
        }
        Returns: number
      }
      lift_expired_member_suspensions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      link_booking_to_champ_match: {
        Args: { p_booking_id: string; p_match_id: string }
        Returns: Json
      }
      link_league_results_to_members: {
        Args: { _club_id: string }
        Returns: {
          members_affected: number
          player_slots_linked: number
          results_linked: number
        }[]
      }
      list_doubles_partner_options: {
        Args: {
          p_champ_id: string
          p_group_number: number
          p_limit?: number
          p_search?: string
          p_token?: string
          p_verify?: string
        }
        Returns: Json
      }
      list_family_doubles_players: {
        Args: {
          p_champ_id: string
          p_group_number: number
          p_token?: string
          p_verify?: string
        }
        Returns: Json
      }
      list_member_credit_transfers: {
        Args: { _club_id: string; _scope?: string }
        Returns: {
          amount: number
          created_at: string
          decided_at: string
          expires_at: string
          from_member_id: string
          from_name: string
          id: string
          note: string
          requested_as: string
          status: string
          to_member_id: string
          to_name: string
        }[]
      }
      list_public_clubs: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          chairman_member_id: string
          club_captain_member_id: string
          created_at: string
          email: string
          id: string
          logo_url: string
          name: string
          nsa_club_id: string
          phone: string
          secretary_member_id: string
          show_delegates_on_landing: boolean
          subdomain: string
          tenant_type: string
          treasurer_member_id: string
        }[]
      }
      lookup_existing_member_for_signup: {
        Args: {
          _club_id: string
          _email: string
          _number?: string
          _phone?: string
        }
        Returns: {
          has_number: boolean
          has_phone: boolean
          id: string
          masked_name: string
        }[]
      }
      lookup_league_player_by_nsa: {
        Args: { _club_subdomain?: string; _nsa_number: string }
        Returns: {
          already_claimed: boolean
          club_id: string
          club_name: string
          club_subdomain: string
          full_name: string
          gender: string
          league_name: string
          masked_name: string
          member_id: string
        }[]
      }
      lookup_member_by_league_number: {
        Args: { _club_id: string; _league_number: string }
        Returns: {
          association_name: string
          id: string
          masked_name: string
        }[]
      }
      maintenance_auto_release_ok: {
        Args: { _case_id: string; _need_verified: boolean }
        Returns: boolean
      }
      maintenance_case_can_transition: {
        Args: { _from: string; _to: string }
        Returns: boolean
      }
      maintenance_claim_dispatch: {
        Args: { _agent: string; _dispatch_id: string; _lease_minutes?: number }
        Returns: {
          attempt: number
          case_id: string
          claimed_by: string | null
          created_at: string
          id: string
          idempotency_key: string
          last_error: string | null
          lease_expires_at: string | null
          next_attempt_at: string
          packet: Json | null
          packet_hash: string | null
          state: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "maintenance_dispatches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      make_club_slug: { Args: { _name: string }; Returns: string }
      make_org_slug: {
        Args: { _abbrev?: string; _name: string }
        Returns: string
      }
      mandate_notification_recipients: {
        Args: { _club_id: string }
        Returns: {
          club_member_id: string
          user_id: string
        }[]
      }
      mark_champ_draw_scope_notified: {
        Args: {
          p_champ_id: string
          p_group_number?: number
          p_round_number: number
          p_stage_key?: string
        }
        Returns: number
      }
      md_admin_enable: {
        Args: { _id: string; _kind: string; _regenerate?: boolean }
        Returns: Json
      }
      md_admin_get: { Args: { _id: string; _kind: string }; Returns: Json }
      md_admin_revoke: { Args: { _id: string; _kind: string }; Returns: Json }
      md_can_manage: { Args: { _id: string; _kind: string }; Returns: string }
      md_context: { Args: { _token: string }; Returns: Json }
      md_device_info: { Args: { _token: string }; Returns: Json }
      md_hdr_assoc_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      md_hdr_champ: { Args: Record<PropertyKey, never>; Returns: string }
      md_hdr_champ_open: { Args: Record<PropertyKey, never>; Returns: boolean }
      md_hdr_club: { Args: Record<PropertyKey, never>; Returns: string }
      md_hdr_court: { Args: Record<PropertyKey, never>; Returns: number }
      md_hdr_fixture_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      md_hdr_league_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      md_hdr_member_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      md_hdr_user_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      md_hdr_writable_fixture_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      md_header_access: {
        Args: Record<PropertyKey, never>
        Returns: {
          club_id: string
          competition_id: string
          competition_kind: string
          created_at: string
          created_by: string | null
          id: string
          regenerated_from: string | null
          revoked_at: string | null
          status: string
          token: string
          token_hash: string
        }
        SetofOptions: {
          from: "*"
          to: "match_day_access"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      md_resolve: {
        Args: { _token: string }
        Returns: {
          club_id: string
          competition_id: string
          competition_kind: string
          created_at: string
          created_by: string | null
          id: string
          regenerated_from: string | null
          revoked_at: string | null
          status: string
          token: string
          token_hash: string
        }
        SetofOptions: {
          from: "*"
          to: "match_day_access"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      md_save_league_rubber: {
        Args: {
          _court: number
          _device?: string
          _fixture_id: string
          _game_scores: Json
          _position: number
          _token: string
        }
        Returns: Json
      }
      md_save_tournament_result: {
        Args: {
          _court: number
          _device?: string
          _game_scores: string
          _match_id: string
          _score: string
          _token: string
          _winner_side: string
        }
        Returns: Json
      }
      md_season_fixtures: {
        Args: { _season: string }
        Returns: {
          association_id: string
          away_team_code: string
          away_team_id: string | null
          away_team_name_snapshot: string | null
          booking_id: string | null
          court_id: number | null
          created_at: string
          division: string
          end_time: string | null
          external_id: string | null
          fixture_date: string
          game_scores: string | null
          home_team_code: string
          home_team_id: string | null
          home_team_name_snapshot: string | null
          id: string
          notes: string | null
          nsa_fixture_id: number | null
          nsa_submission_notes: string | null
          nsa_submitted_at: string | null
          nsa_submitted_by: string | null
          round_id: string | null
          score: string | null
          season_id: string | null
          start_time: string | null
          status: string
          updated_at: string
          venue_name: string
          winner_team_code: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "platform_league_fixtures"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      md_window: {
        Args: { _id: string; _kind: string }
        Returns: Record<string, unknown>
      }
      meeting_agm_list: { Args: { p_club: string }; Returns: Json }
      meeting_context: { Args: { p_club: string }; Returns: Json }
      meeting_delete: { Args: { p_id: string }; Returns: undefined }
      meeting_finalize_agenda: { Args: { p_id: string }; Returns: undefined }
      meeting_minutes_publish_draft: {
        Args: {
          p_file_name: string
          p_file_path: string
          p_minutes: string
          p_size_bytes: number
          p_title: string
        }
        Returns: string
      }
      meeting_minutes_save: {
        Args: {
          p_approved_on: string
          p_ballot: string
          p_club: string
          p_content: Json
          p_meeting: string
          p_members_visible: boolean
        }
        Returns: string
      }
      meeting_minutes_set_status: {
        Args: { p_minutes: string; p_status: string }
        Returns: undefined
      }
      meeting_minutes_sign: {
        Args: {
          p_file_name: string
          p_file_path: string
          p_minutes: string
          p_signature_path: string
          p_size_bytes: number
          p_title: string
        }
        Returns: string
      }
      meeting_recording_add: {
        Args: {
          p_item: string
          p_mime: string
          p_minutes: string
          p_name: string
          p_path: string
          p_size: number
        }
        Returns: string
      }
      meeting_recording_delete: { Args: { p_id: string }; Returns: string }
      meeting_recording_mark_applied: {
        Args: { p_id: string }
        Returns: undefined
      }
      meeting_recordings_list: { Args: { p_minutes: string }; Returns: Json }
      meeting_reopen_agenda: { Args: { p_id: string }; Returns: undefined }
      meeting_save: {
        Args: {
          p_agenda: Json
          p_club: string
          p_documents: Json
          p_id: string
          p_meeting_at: string
          p_title: string
          p_venue: string
        }
        Returns: string
      }
      member_access_blocked: {
        Args: { _club_id: string; _member_id?: string; _user_id: string }
        Returns: boolean
      }
      member_account_gate: {
        Args: { _club_member_id: string; _extra?: number }
        Returns: {
          allowance: number
          current_owing: number
          projected_owing: number
          shortfall: number
        }[]
      }
      member_birth_date_get: { Args: { p_member_id: string }; Returns: Json }
      member_birth_date_set: {
        Args: { p_dob: string; p_member_id: string; p_replace?: boolean }
        Returns: boolean
      }
      member_booking_eligibility: {
        Args: { _club_id: string; _club_member_id: string; _extra?: number }
        Returns: Json
      }
      member_competition_status: {
        Args: { _club_member_ids: string[] }
        Returns: {
          association_id: string
          association_name: string
          club_member_id: string
          league_checked_at: string
          league_number: string
          league_source: string
          league_status: string
          ssa_checked_at: string
          ssa_number: string
          ssa_status: string
        }[]
      }
      member_credit_allowed: {
        Args: { _club_member_id: string }
        Returns: number
      }
      member_credit_settings: {
        Args: { _club_id: string; _club_member_id?: string }
        Returns: Json
      }
      member_free_lights: { Args: { _member: string }; Returns: boolean }
      member_has_permission: {
        Args: { _member_id: string; _permission: string }
        Returns: boolean
      }
      member_in_permission_roles: {
        Args: { _club_id: string; _role_ids: string[]; _user_id: string }
        Returns: boolean
      }
      member_is_delegate_of: {
        Args: { p_grantor: string; p_user: string }
        Returns: boolean
      }
      member_outstanding_breakdown: {
        Args: { p_club_member_id: string }
        Returns: Json
      }
      member_transferable_credit: {
        Args: { _club_id: string; _member_id: string }
        Returns: number
      }
      merge_people: {
        Args: { _dup_id: string; _keep_id: string }
        Returns: undefined
      }
      mobile_booking_assert_ready: {
        Args: {
          p_club_id: string
          p_court_id: number
          p_date: string
          p_duration_minutes: number
          p_guest_name?: string
          p_ignore_booking_id?: string
          p_member_id: string
          p_opponent_member_id?: string
          p_start_time: string
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_booking_availability: {
        Args: {
          p_club_id: string
          p_date: string
          p_member_id: string
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_booking_balance_gate: {
        Args: { p_club_id: string; p_member_id: string }
        Returns: Json
      }
      mobile_booking_cancel: {
        Args: {
          p_booking_id: string
          p_club_id: string
          p_member_id: string
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_booking_create: {
        Args: {
          p_club_id: string
          p_court_id: number
          p_date: string
          p_duration_minutes: number
          p_guest_name?: string
          p_is_friendly?: boolean
          p_light_fee_split?: string
          p_lights_requested?: boolean
          p_member_id: string
          p_opponent_member_id?: string
          p_start_time: string
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_booking_detail_payload: {
        Args: {
          p_booking_id: string
          p_club_id: string
          p_member_id: string
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_booking_history_payload: {
        Args: { p_club_id: string; p_member_id: string; p_sync_secret: string }
        Returns: Json
      }
      mobile_booking_row_payload: {
        Args: {
          p_booking: Omit<
            Database["public"]["Tables"]["bookings"]["Row"],
            Database["public"]["Tables"]["bookings"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      mobile_booking_update: {
        Args: {
          p_booking_id: string
          p_club_id: string
          p_court_id: number
          p_date: string
          p_duration_minutes: number
          p_is_friendly?: boolean
          p_light_fee_split?: string
          p_lights_requested?: boolean
          p_member_id: string
          p_opponent_member_id?: string
          p_start_time: string
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_complete_tournament_score: {
        Args: {
          p_club_id: string
          p_duration_s: number
          p_game_scores: string
          p_match_id: string
          p_member_id: string
          p_score: string
          p_sync_secret: string
          p_winner_side: string
        }
        Returns: Json
      }
      mobile_get_tournament_scoring_match: {
        Args: {
          p_club_id: string
          p_match_id: string
          p_member_id: string
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_internal_secret_ok: {
        Args: { p_sync_secret: string }
        Returns: boolean
      }
      mobile_mark_notifications_read: {
        Args: {
          p_club_id: string
          p_member_id: string
          p_notification_ids: string[]
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_member_finance_payload: {
        Args: { p_club_id: string; p_member_id: string; p_sync_secret: string }
        Returns: Json
      }
      mobile_member_spend_summary: {
        Args: { p_club_id: string; p_member_id: string; p_sync_secret: string }
        Returns: Json
      }
      mobile_platform_admin_club_overview: {
        Args: {
          p_admin_user_id: string
          p_club_id: string
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_platform_admin_clubs: {
        Args: {
          p_admin_user_id: string
          p_search?: string
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_player_club_context: {
        Args: { p_club_id: string; p_member_id: string; p_sync_secret: string }
        Returns: Json
      }
      mobile_player_competition_payload: {
        Args: { p_club_id: string; p_member_id: string; p_sync_secret: string }
        Returns: Json
      }
      mobile_player_home_payload: {
        Args: {
          p_club_id: string
          p_from?: string
          p_member_id: string
          p_sync_secret: string
          p_to?: string
        }
        Returns: Json
      }
      mobile_player_home_payload_base: {
        Args: {
          p_club_id: string
          p_from?: string
          p_member_id: string
          p_sync_secret: string
          p_to?: string
        }
        Returns: Json
      }
      mobile_resolve_auth_user_club_access: {
        Args: { p_auth_user_id: string; p_email: string; p_sync_secret: string }
        Returns: Json
      }
      mobile_resolve_google_club_access: {
        Args: {
          p_email: string
          p_google_subject: string
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_scoreable_tournament_matches: {
        Args: { p_club_id: string; p_member_id: string; p_sync_secret: string }
        Returns: Json
      }
      mobile_scoring_side_label: {
        Args: { p_partner: string; p_primary: string }
        Returns: string
      }
      mobile_tournament_notification: {
        Args: {
          p_action?: string
          p_club_id: string
          p_divisions?: number[]
          p_member_id: string
          p_notification_id: string
          p_sync_secret: string
        }
        Returns: Json
      }
      mobile_tournament_sync_payload: {
        Args: { sync_secret: string }
        Returns: Json
      }
      mobile_update_tournament_live_score: {
        Args: {
          p_club_id: string
          p_game_scores: string
          p_match_id: string
          p_member_id: string
          p_side_a_points: number
          p_side_b_points: number
          p_sync_secret: string
        }
        Returns: Json
      }
      move_player_to_league_pool: {
        Args: {
          p_club_id: string
          p_club_member_id: string
          p_source_league_id: string
          p_target_league_id: string
          p_week_start_date: string
        }
        Returns: undefined
      }
      move_player_to_lineup:
        | {
            Args: {
              p_club_id: string
              p_club_member_id: string
              p_target_league_id: string
              p_target_position: number
              p_week_start_date: string
            }
            Returns: undefined
          }
        | {
            Args: {
              p_allow_multi?: boolean
              p_club_id: string
              p_club_member_id: string
              p_target_league_id: string
              p_target_position: number
              p_week_start_date: string
            }
            Returns: undefined
          }
      my_admin_tenants: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
          subdomain: string
          tenant_type: string
        }[]
      }
      my_ai_bug_statuses: {
        Args: { _ids: string[] }
        Returns: {
          id: string
          status: string
          verification: string
        }[]
      }
      my_ai_maintenance_statuses: {
        Args: { _bug_ids: string[] }
        Returns: {
          bug_report_id: string
          status: string
        }[]
      }
      my_arrival_bookings: { Args: Record<PropertyKey, never>; Returns: Json }
      my_bar_purchases: {
        Args: {
          _club_id: string
          _club_member_id: string
          p_sync_secret?: string
        }
        Returns: Json
      }
      my_can_manage_club_comms: { Args: { _club_id: string }; Returns: boolean }
      my_can_manage_club_documents: {
        Args: { _club_id: string }
        Returns: boolean
      }
      my_can_read_all_club_documents: {
        Args: { _club_id: string }
        Returns: boolean
      }
      my_club_member_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      my_family_fees: { Args: { _club_member_id: string }; Returns: Json }
      my_observation_bookings: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      new_invite_token: { Args: Record<PropertyKey, never>; Returns: string }
      new_model_cap: {
        Args: { _capability: string; _club_id: string; _user_id: string }
        Returns: boolean
      }
      next_bottom_ladder_position: {
        Args: { _club_id: string; _gender: string }
        Returns: number
      }
      next_league_week_start: {
        Args: { _dow: number; _from: string }
        Returns: string
      }
      norm_person_name: { Args: { _name: string }; Returns: string }
      norm_phone_tail: { Args: { _phone: string }; Returns: string }
      normalise_competition_level: { Args: { _raw: string }; Returns: string }
      notify_champ_round_draw: {
        Args: {
          p_champ_id: string
          p_group_number: number
          p_round_number: number
          p_sections?: number[]
          p_stage_key?: string
        }
        Returns: Json
      }
      notify_doubles_pair: {
        Args: { p_pair_id: string; p_token?: string; p_verify?: string }
        Returns: Json
      }
      nsc_treasurer_domain_access: {
        Args: { _club_id: string; _permission: string; _user_id: string }
        Returns: boolean
      }
      office_role_defaults: { Args: { _role_name: string }; Returns: string[] }
      office_to_role_name: { Args: { _office: string }; Returns: string }
      open_bar_guest_tab:
        | { Args: { _code: string; _guest_name: string }; Returns: Json }
        | {
            Args: { _code: string; _guest_name: string; _guest_phone?: string }
            Returns: Json
          }
      open_club_registration: {
        Args: {
          _club_id: string
          _confirmed: boolean
          _email: string
          _name: string
          _role: string
        }
        Returns: boolean
      }
      open_my_bar_tab: {
        Args: {
          _club_id: string
          _club_member_id: string
          _sync_secret?: string
        }
        Returns: Json
      }
      org_club_missing_birth_count_for: {
        Args: { _club_id: string; _org_id: string }
        Returns: number
      }
      org_descendants: {
        Args: { _org_id: string }
        Returns: {
          org_id: string
        }[]
      }
      org_federation_root: { Args: { _org_id: string }; Returns: string }
      org_grouping_club_ids: {
        Args: { _org_id: string }
        Returns: {
          club_id: string
        }[]
      }
      org_grouping_descendants: {
        Args: { _org_id: string }
        Returns: {
          org_id: string
        }[]
      }
      org_junior_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          club_id: string
          juniors: number
        }[]
      }
      org_junior_counts_for: {
        Args: { _org_id: string }
        Returns: {
          club_id: string
          juniors: number
        }[]
      }
      org_junior_members_for: {
        Args: { _club_id: string; _org_id: string }
        Returns: {
          age: number
          age_group: string
          gender: string
          member_id: string
          name: string
        }[]
      }
      org_junior_players_for: {
        Args: { _club_id: string; _org_id: string }
        Returns: {
          age: number
          age_group: string
          estimated_group: string
          gender: string
          has_person: boolean
          junior_player: boolean
          junior_source: string
          last_junior_event_on: string
          member_id: string
          name: string
          review_note: string
          sportyhq_section: string
        }[]
      }
      org_owning_association: { Args: { _org_id: string }; Returns: string }
      people_duplicate_candidates: {
        Args: { _limit?: number }
        Returns: {
          confidence: number
          person_a_club: string
          person_a_id: string
          person_a_name: string
          person_b_club: string
          person_b_id: string
          person_b_name: string
          reasons: string[]
        }[]
      }
      perm_club_matrix: {
        Args: { _club_id: string }
        Returns: {
          caps: string[]
          club_member_id: string
          denies: string[]
          grants: string[]
          name: string
          offices: string[]
          roles: string[]
        }[]
      }
      perm_set_override: {
        Args: {
          _capability: string
          _club_id: string
          _effect: string
          _member_id: string
          _reason?: string
        }
        Returns: Json
      }
      perm_slug_granted: {
        Args: { _held: string[]; _slug: string }
        Returns: boolean
      }
      person_age: { Args: { _person_id: string }; Returns: number }
      person_age_group: { Args: { _person_id: string }; Returns: string }
      person_match_candidates: {
        Args: { _first: string; _last: string; _phone_tail: string }
        Returns: {
          club_id: string
          email: string
          id: string
          name: string
          phone: string
          source: string
          user_id: string
        }[]
      }
      platform_attach_user_to_club: {
        Args: { p_club_id: string; p_user_id: string }
        Returns: string
      }
      platform_club_adoption: {
        Args: Record<PropertyKey, never>
        Returns: {
          admins: number
          club_id: string
          club_name: string
          created_at: string
          first_member_email: string
          first_member_id: string
          first_member_name: string
          first_signup: string
          has_subscription: boolean
          last_signup: string
          members: number
          signed_up: number
          signups_30d: number
          signups_7d: number
          subdomain: string
          tenant_type: string
        }[]
      }
      platform_grant_club_admin: {
        Args: { p_club_member_id: string }
        Returns: boolean
      }
      platform_unaffiliated_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          name: string
          phone: string
          user_id: string
        }[]
      }
      post_gateway_fee: {
        Args: {
          _amount: number
          _club_id: string
          _club_member_id?: string
          _desc: string
          _journal_ref: string
          _method?: string
        }
        Returns: number
      }
      post_gateway_fee_correction: {
        Args: {
          _actual_fee: number
          _at?: string
          _club_id: string
          _desc?: string
          _journal_ref: string
        }
        Returns: number
      }
      post_gateway_payout_fees: { Args: { _on?: string }; Returns: number }
      post_journal: {
        Args: {
          p_club_id: string
          p_description?: string
          p_lines: Json
          p_ref?: string
        }
        Returns: string
      }
      process_booking_no_shows: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      promote_all_sportyhq_associations: {
        Args: { _create_tenants?: boolean }
        Returns: number
      }
      promote_all_sportyhq_clubs: {
        Args: { _limit?: number; _parent_key?: string }
        Returns: number
      }
      promote_all_sportyhq_org_members: {
        Args: { _limit?: number; _org_id?: string }
        Returns: number
      }
      promote_sportyhq_association: {
        Args: { _create_tenant?: boolean; _org_id: string }
        Returns: string
      }
      promote_sportyhq_org: {
        Args: { _club_id?: string; _org_id: string; _parent_org_id?: string }
        Returns: string
      }
      promote_sportyhq_org_member: {
        Args: { _member_id: string; _person_id?: string }
        Returns: string
      }
      propose_doubles_partner: {
        Args: {
          p_champ_id: string
          p_group_number: number
          p_partner_member_id: string
          p_pay_for_partner?: boolean
          p_token?: string
          p_verify?: string
        }
        Returns: Json
      }
      propose_doubles_partner_external: {
        Args: {
          p_champ_id: string
          p_club_id?: string
          p_consent?: boolean
          p_email?: string
          p_gender?: string
          p_group_number: number
          p_name?: string
          p_partner_member_id?: string
          p_phone?: string
          p_token?: string
          p_verify?: string
        }
        Returns: Json
      }
      purchase_data_bundle: {
        Args: {
          _club_id: string
          _cost?: number
          _notes?: string
          _purchased_at?: string
          _size_mb: number
        }
        Returns: string
      }
      qr_bar_sale_status: { Args: { _sale_id: string }; Returns: Json }
      qr_record_visitor_sale: {
        Args: {
          _bar_item_id: string
          _code: string
          _note?: string
          _payment_method?: string
          _quantity: number
          _visitor_name: string
        }
        Returns: Json
      }
      recalc_club_ranking_points: {
        Args: { _apply?: boolean; _club_id: string }
        Returns: {
          computed: number
          drift: number
          member_id: string
          member_name: string
          stored: number
        }[]
      }
      recalc_league_fixture_totals: {
        Args: { _fixture_id: string }
        Returns: undefined
      }
      record_bar_counter_visitor_sale: {
        Args: {
          _club_id: string
          _lines: Json
          _payment_method?: string
          _visitor_name: string
          _visitor_phone?: string
        }
        Returns: Json
      }
      record_bar_terminal_sale: {
        Args: {
          _buyer_name?: string
          _club_id?: string
          _code?: string
          _lines: Json
        }
        Returns: Json
      }
      record_booking_arrival: {
        Args: {
          _accuracy_m: number
          _booking_id: string
          _latitude: number
          _longitude: number
          _manual?: boolean
        }
        Returns: Json
      }
      record_booking_observation: {
        Args: {
          _accuracy_m: number
          _booking_id: string
          _latitude: number
          _longitude: number
          _manual?: boolean
        }
        Returns: Json
      }
      record_collection_payment: {
        Args: { _collection_id: string }
        Returns: Json
      }
      record_mandate_initial_payment: {
        Args: { _mandate_id: string }
        Returns: Json
      }
      record_sportyhq_junior_evidence: {
        Args: {
          _age_group: string
          _event: string
          _last_junior_event_on: string
          _member_id: string
          _section: string
        }
        Returns: boolean
      }
      recurring_next_due: { Args: { _d: string; _f: string }; Returns: string }
      refresh_member_stats_cache: {
        Args: { _member_id: string }
        Returns: string
      }
      refresh_stale_member_stats: { Args: { _limit?: number }; Returns: number }
      refresh_tournament_entry_fee: {
        Args: { p_registration_id: string }
        Returns: string
      }
      register_doubles_pair: {
        Args: {
          _champ_id: string
          _member_id: string
          _partner_member_id: string
        }
        Returns: Json
      }
      register_players_for_champ: {
        Args: { p_champ_id: string; p_entries: Json; p_payer_member_id: string }
        Returns: Json
      }
      registration_partner_for: {
        Args: {
          p_group: number
          r: Omit<
            Database["public"]["Tables"]["club_champs_registrations"]["Row"],
            Database["public"]["Tables"]["club_champs_registrations"]["ComputedFields"]
          >
        }
        Returns: string
      }
      reject_club_claim: {
        Args: { _reason: string; _request_id: string }
        Returns: undefined
      }
      reject_ladder_move_pending: {
        Args: { _pending_id: string }
        Returns: boolean
      }
      release_email_outbox_lease: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      release_expired_champ_holds: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      rename_internal_league_association: {
        Args: { _association_id: string; _discipline?: string; _name: string }
        Returns: undefined
      }
      replace_unplayed_structured_stage: {
        Args: {
          p_division_key: string
          p_new_stage: Json
          p_stage_key: string
          p_tid: string
        }
        Returns: Json
      }
      request_account_delegation: {
        Args: {
          _delegate_cell: string
          _delegate_member_number: string
          _grantor_member_id: string
        }
        Returns: {
          club_id: string
          created_at: string
          delegate_member_id: string
          family_group_id: string | null
          grantor_member_id: string
          id: string
          requested_at: string
          requested_by_user_id: string | null
          responded_at: string | null
          revoked_at: string | null
          revoked_by_user_id: string | null
          scope: string
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "member_account_delegations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      request_club_claim: {
        Args: {
          _claimed_role: string
          _club_id: string
          _note: string
          _phone: string
        }
        Returns: string
      }
      request_member_credit_transfer: {
        Args: {
          _amount: number
          _club_id: string
          _from_member_id: string
          _note?: string
          _to_member_id: string
        }
        Returns: string
      }
      request_wifi_access: { Args: { _club_member_id: string }; Returns: Json }
      reserve_nomination_email: {
        Args: { _campaign_id: string; _member_id: string }
        Returns: Json
      }
      reset_club_finances: { Args: { p_club_id: string }; Returns: Json }
      reset_event_invites: { Args: { _event_id: string }; Returns: number }
      reset_tournament_result: {
        Args: {
          p_expected_updated_at: string
          p_match_id: string
          p_preview?: boolean
          p_reason?: string
        }
        Returns: Json
      }
      resolve_host_billing_member: {
        Args: { p_club_member_id: string; p_host_club_id: string }
        Returns: string
      }
      resolve_invite_short_code: { Args: { p_code: string }; Returns: string }
      resolve_member_activation: { Args: { _token: string }; Returns: Json }
      resolve_qr_short_code: { Args: { _code: string }; Returns: Json }
      respond_doubles_pair: {
        Args: {
          p_accept: boolean
          p_pair_id: string
          p_token?: string
          p_verify?: string
        }
        Returns: Json
      }
      respond_league_week_availability: {
        Args: {
          _club_member_id: string
          _response: string
          _week_start_date: string
        }
        Returns: undefined
      }
      respond_member_credit_transfer: {
        Args: { _accept: boolean; _transfer_id: string }
        Returns: Json
      }
      respond_to_booking_invite: {
        Args: { invite_token: string; new_status: string; reason?: string }
        Returns: undefined
      }
      respond_tournament_invite: {
        Args: { p_accept: boolean; p_token: string }
        Returns: Json
      }
      respond_tournament_invite_public: {
        Args: {
          p_accept: boolean
          p_divisions?: number[]
          p_token: string
          p_verify?: string
        }
        Returns: Json
      }
      restore_permission_snapshot: {
        Args: { p_snapshot_id: string }
        Returns: undefined
      }
      reverse_ranking_points_pending: {
        Args: { _pending_id: string; _reason?: string }
        Returns: undefined
      }
      review_membership_application: {
        Args: { _approve: boolean; _member_id: string }
        Returns: undefined
      }
      review_platform_invoice_eft_proof: {
        Args: { _approve: boolean; _invoice_id: string; _note?: string }
        Returns: undefined
      }
      review_staff_application: {
        Args: { _approve: boolean; _member_id: string }
        Returns: undefined
      }
      run_permission_shadow: { Args: { _club_id: string }; Returns: Json }
      save_bells_match_result: {
        Args: {
          _match_id: string
          _side_a_points: number
          _side_b_points: number
        }
        Returns: {
          bell_ends_at: string | null
          bell_paused_seconds: number | null
          booking_id: string | null
          bracket_position: number | null
          bye_member_id: string | null
          champ_id: string
          court_id: number | null
          created_at: string
          division_id: string | null
          draw_notice_confirmed_at: string | null
          draw_notice_sent_at: string | null
          draw_notice_state: string | null
          draw_notice_wa_pending: boolean
          forfeit_member_id: string | null
          game_scores: string | null
          group_number: number
          handicap_a: number
          handicap_b: number
          handicap_locked: boolean
          id: string
          is_bye: boolean
          leg: string | null
          partner_a_member_id: string | null
          partner_b_member_id: string | null
          placeholder_a: string | null
          placeholder_b: string | null
          play_by: string | null
          player_a_member_id: string | null
          player_b_member_id: string | null
          pool_id: string | null
          pool_number: number | null
          round_id: string | null
          round_number: number
          scheduled_date: string | null
          scheduled_time: string | null
          score: string | null
          section_number: number | null
          side_a_points: number | null
          side_b_points: number | null
          stage: string
          stage_id: string | null
          stage_key: string | null
          stage_label: string | null
          status: string
          updated_at: string
          winner_member_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "club_champs_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_marker_match_result: {
        Args: {
          _club_id: string
          _confirmed: boolean
          _duration_s: number
          _game_scores: string
          _match_id: string
          _notes: string
          _player_a_member_id: string
          _player_b_member_id: string
          _score: string
          _tournament_match_id?: string
          _winner_member_id: string
        }
        Returns: string
      }
      save_my_application_progress: {
        Args: { _club_member_id: string; _progress: Json }
        Returns: boolean
      }
      save_tournament_plan_version: {
        Args: {
          _expected_version: number
          _note?: string
          _stage_plans: Json
          _starting_default: Json
          _tournament_id: string
        }
        Returns: Json
      }
      scope_eligible_club_ids: {
        Args: { _club_id: string; _owner_org_id: string; _scope: string }
        Returns: {
          club_id: string
        }[]
      }
      search_league_players_by_name: {
        Args: { _club_subdomain?: string; _query: string }
        Returns: {
          already_claimed: boolean
          club_name: string
          club_subdomain: string
          masked_name: string
          member_id: string
          nsa_number: string
        }[]
      }
      search_registerable_clubs: {
        Args: { _q: string }
        Returns: {
          claim_pending: boolean
          id: string
          is_claimable: boolean
          name: string
          parent_association: string
          region: string
          subdomain: string
          tenant_type: string
        }[]
      }
      seed_club_balance_template: {
        Args: { p_club_id: string }
        Returns: string
      }
      seed_club_document_categories: {
        Args: { _club_id: string }
        Returns: undefined
      }
      seed_club_settle_account_template: {
        Args: { p_club_id: string }
        Returns: string
      }
      seed_club_welcome_template: {
        Args: { p_club_id: string }
        Returns: string
      }
      seed_linked_national_body_fees: {
        Args: { p_league_association_id: string; p_season_year?: number }
        Returns: number
      }
      seed_member_default_fees: {
        Args: { p_club_member_id: string }
        Returns: undefined
      }
      seed_ranking_points_from_ladder: {
        Args: {
          _club_id: string
          _step?: number
          _top_score?: number
          _unranked_default?: number
        }
        Returns: number
      }
      self_schedule_champ_match: {
        Args: {
          p_court_id: number
          p_date: string
          p_duration_minutes?: number
          p_fill_hold?: boolean
          p_match_id: string
          p_time: string
        }
        Returns: Json
      }
      send_champ_fixture_draw_notices: {
        Args: { p_champ_id: string; p_match_ids?: string[] }
        Returns: Json
      }
      send_champ_invite_notifications: {
        Args: {
          p_app_silent?: boolean
          p_champ_id: string
          p_description?: string
          p_message: string
          p_mode?: string
          p_recipients: Json
          p_send_email?: boolean
          p_title: string
        }
        Returns: Json
      }
      send_csir_invite_via_club_smtp: {
        Args: { p_email: string }
        Returns: number
      }
      send_tournament_invites_via_platform: {
        Args: {
          p_champ_id: string
          p_club_host: string
          p_club_name: string
          p_functions_url: string
          p_key: string
          p_limit: number
          p_tournament_name: string
        }
        Returns: number
      }
      set_booking_opponent: {
        Args: { _booking_id: string; _opponent_member_id: string }
        Returns: Json
      }
      set_club_bar_switch: {
        Args: { _club_id: string; _key: string; _value: boolean }
        Returns: undefined
      }
      set_club_billing_frequency: {
        Args: { _billing_option: string; _club_id: string }
        Returns: string
      }
      set_club_location: {
        Args: {
          _club_id: string
          _latitude: number
          _longitude: number
          _radius_m?: number
        }
        Returns: Json
      }
      set_club_sla_payment_method: {
        Args: { _club_id: string; _method: string }
        Returns: string
      }
      set_club_subscription_baseline: {
        Args: {
          _actor_name?: string
          _amount: number
          _club_id: string
          _currency: string
          _cycle: string
          _member_count: number
        }
        Returns: string
      }
      set_club_subscription_baseline_cycle: {
        Args: { _club_id: string; _cycle: string }
        Returns: undefined
      }
      set_contact_sharing: {
        Args: {
          p_adult_confirmed?: boolean
          p_guardian_confirm?: boolean
          p_guardian_name?: string
          p_guardian_phone?: string
          p_member_id: string
          p_share: boolean
          p_source?: string
        }
        Returns: Json
      }
      set_doubles_pair_payer: {
        Args: {
          p_champ_id: string
          p_group_number: number
          p_mode: string
          p_token?: string
          p_verify?: string
        }
        Returns: Json
      }
      set_doubles_pairing_locked: {
        Args: { p_champ_id: string; p_locked: boolean }
        Returns: boolean
      }
      set_gobook_booking_partner: {
        Args: { _booking_id: string; _partner_member_id: string }
        Returns: Json
      }
      set_journal_entry_date: {
        Args: { _club_id: string; _date: string; _ref: string }
        Returns: undefined
      }
      set_junior_group: {
        Args: {
          _age_group: string
          _gender_group: string
          _member_id: string
          _org_id?: string
        }
        Returns: undefined
      }
      set_junior_list_state: {
        Args: { _member_id: string; _org_id?: string; _state: string }
        Returns: undefined
      }
      set_junior_player: {
        Args: { _member_id: string; _on: boolean; _org_id?: string }
        Returns: undefined
      }
      set_member_credit_allowed: {
        Args: { _amount: number; _club_id: string; _club_member_id?: string }
        Returns: Json
      }
      set_my_bar_pin: {
        Args: {
          _club_member_id: string
          _current_pin?: string
          _otp?: string
          _pin: string
        }
        Returns: Json
      }
      settle_bar_guest_tab: {
        Args: { _method: string; _tab_id: string; _token: string }
        Returns: Json
      }
      shares_club_with: { Args: { _target_user_id: string }; Returns: boolean }
      shop_effective_price: {
        Args: { _at?: string; _options: Json; _regular: number }
        Returns: number
      }
      shop_order_payment_link: { Args: { _order_id: string }; Returns: Json }
      shop_place_guest_order: {
        Args: {
          _bar_item_id: string
          _code: string
          _guest_name: string
          _guest_phone: string
          _lines: Json
          _request_id: string
        }
        Returns: Json
      }
      shop_place_order: {
        Args: {
          _bar_item_id: string
          _club_member_id: string
          _lines: Json
          _request_id: string
        }
        Returns: number
      }
      shop_qr_order_items: { Args: { _code: string }; Returns: Json }
      shop_reconcile_order_payments: {
        Args: { _club_id: string }
        Returns: undefined
      }
      shop_set_order_status: {
        Args: { _order_id: string; _status: string }
        Returns: undefined
      }
      slot_watch_list: {
        Args: { p_club_id: string; p_date: string; p_member_id?: string }
        Returns: {
          court_id: number
          end_time: string
          mine: boolean
          start_time: string
          waiting: number
        }[]
      }
      slot_watch_set: {
        Args: {
          p_court_id: number
          p_date: string
          p_end: string
          p_member_id: string
          p_on: boolean
          p_start: string
        }
        Returns: boolean
      }
      snapshot_all_club_rankings: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      snapshot_club_permissions: {
        Args: { p_club_id: string; p_reason?: string }
        Returns: number
      }
      snapshot_club_rankings: {
        Args: { _club_id: string; _period?: string }
        Returns: string
      }
      start_arrears_plan: {
        Args: { p_mandate_id: string; p_months: number }
        Returns: Json
      }
      step_apply_partner_cover: {
        Args: {
          p_cover_ids: string[]
          p_payer_member_id: string
          p_payment_ref: string
          p_primary_registration_id: string
        }
        Returns: Json
      }
      step_charge_pair_to_account: {
        Args: {
          p_registration_id: string
          p_scope: string
          p_token: string
          p_verify: string
        }
        Returns: Json
      }
      step_pair_payment_context: {
        Args: {
          p_registration_id: string
          p_scope?: string
          p_token?: string
          p_user_id?: string
          p_verify?: string
        }
        Returns: Json
      }
      step_prepare_draw: {
        Args: {
          p_champ_id: string
          p_entries: Json
          p_rebuild?: boolean
          p_spec: Json
        }
        Returns: Json
      }
      step_reconcile_admin_entrants: {
        Args: { p_champ_id: string }
        Returns: Json
      }
      step_sync_admin_entrants: {
        Args: { p_champ_id: string; p_entrants: Json; p_fee_due: boolean }
        Returns: Json
      }
      store_bar_otp: {
        Args: { _club_member_id: string; _code: string }
        Returns: Json
      }
      structured_commit: { Args: { p_ops: Json; p_tid: string }; Returns: Json }
      submit_my_bar_account_order: {
        Args: {
          _club_id: string
          _club_member_id: string
          _lines: Json
          _request_id: string
        }
        Returns: Json
      }
      submit_platform_invoice_eft_proof: {
        Args: { _invoice_id: string; _path: string }
        Returns: undefined
      }
      swiss_pilot_allowed: { Args: { _club_id: string }; Returns: boolean }
      swiss_pilot_record_result: {
        Args: {
          _draw_id: string
          _key: string
          _replace?: boolean
          _score: string
          _winner: string
        }
        Returns: Json
      }
      sync_association_clubs_from_federation: {
        Args: { _tenant_id?: string }
        Returns: number
      }
      sync_bells_match_state: {
        Args: {
          _bell_ends_at?: string
          _bell_paused_seconds?: number
          _match_id: string
          _patch_timer?: boolean
          _side_a_points: number
          _side_b_points: number
          _status?: string
        }
        Returns: {
          bell_ends_at: string | null
          bell_paused_seconds: number | null
          booking_id: string | null
          bracket_position: number | null
          bye_member_id: string | null
          champ_id: string
          court_id: number | null
          created_at: string
          division_id: string | null
          draw_notice_confirmed_at: string | null
          draw_notice_sent_at: string | null
          draw_notice_state: string | null
          draw_notice_wa_pending: boolean
          forfeit_member_id: string | null
          game_scores: string | null
          group_number: number
          handicap_a: number
          handicap_b: number
          handicap_locked: boolean
          id: string
          is_bye: boolean
          leg: string | null
          partner_a_member_id: string | null
          partner_b_member_id: string | null
          placeholder_a: string | null
          placeholder_b: string | null
          play_by: string | null
          player_a_member_id: string | null
          player_b_member_id: string | null
          pool_id: string | null
          pool_number: number | null
          round_id: string | null
          round_number: number
          scheduled_date: string | null
          scheduled_time: string | null
          score: string | null
          section_number: number | null
          side_a_points: number | null
          side_b_points: number | null
          stage: string
          stage_id: string | null
          stage_key: string | null
          stage_label: string | null
          status: string
          updated_at: string
          winner_member_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "club_champs_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      sync_committee_fee_category: { Args: { _club: string }; Returns: number }
      take_tournament_snapshot: {
        Args: { _label: string; _tid: string }
        Returns: string
      }
      tournament_bookable_court_ids: {
        Args: { _champ: string; _round_label?: string; _stage?: string }
        Returns: number[]
      }
      tournament_division_options: {
        Args: { p_champ_id: string; p_member_id?: string }
        Returns: Json
      }
      tournament_doubles_pairs: { Args: { p_champ_id: string }; Returns: Json }
      tournament_eligibility_summary: {
        Args: { _tournament_id: string }
        Returns: {
          club_count: number
          member_count: number
          scope: string
          scope_org_name: string
        }[]
      }
      tournament_eligible_club_ids: {
        Args: { _tournament_id: string }
        Returns: {
          club_id: string
        }[]
      }
      tournament_entrant_directory: {
        Args: { p_tournament_id: string }
        Returns: {
          club_id: string
          club_name: string
          display_name: string
          gender: string
          invite_status: string
          is_own_club: boolean
          is_user: boolean
          ladder_position: number
          member_id: string
          ranking_points: number
        }[]
      }
      tournament_event_kind: { Args: { _champ: string }; Returns: string }
      tournament_fee_allocation: {
        Args: { p_tournament_id: string }
        Returns: {
          association_fee_cents: number
          entry_fee_cents: number
          federation_fee_cents: number
          host_fee_cents: number
          other_expenses_cents: number
          over_allocated: boolean
          owner_kind: string
          owner_name: string
          owner_net_cents: number
          owner_org_id: string
          platform_fee_cents: number
        }[]
      }
      tournament_group_display_label: {
        Args: { p_beta: Json; p_group: number; p_raw: string }
        Returns: string
      }
      tournament_host_club_ids: { Args: { _champ: string }; Returns: string[] }
      tournament_host_courts: {
        Args: { _club_ids: string[] }
        Returns: {
          club_id: string
          court_id: number
          is_external: boolean
          name: string
          venue_name: string
        }[]
      }
      tournament_invite_contact_context: {
        Args: { p_token: string }
        Returns: Json
      }
      tournament_invite_directory: {
        Args: {
          p_club_id?: string
          p_club_ids?: string[]
          p_limit?: number
          p_scope?: string
          p_search?: string
          p_tournament_id?: string
        }
        Returns: {
          club_id: string
          club_name: string
          display_name: string
          gender: string
          invite_status: string
          is_own_club: boolean
          is_user: boolean
          ladder_position: number
          member_id: string
          ranking_points: number
        }[]
      }
      tournament_invite_league_member_ids: {
        Args: {
          p_club_id?: string
          p_contactable_only?: boolean
          p_include_reserves?: boolean
          p_league_ids?: string[]
          p_scope?: string
          p_tournament_id?: string
        }
        Returns: {
          club_id: string
          is_reserve: boolean
          league_id: string
          member_id: string
        }[]
      }
      tournament_invite_league_tree: {
        Args: { p_club_id?: string; p_scope?: string; p_tournament_id?: string }
        Returns: {
          association_name: string
          club_id: string
          club_name: string
          contactable_count: number
          is_reserve: boolean
          league_id: string
          league_name: string
          level: number
          player_count: number
          season_year: number
        }[]
      }
      tournament_invite_member_directory: {
        Args: {
          p_club_id?: string
          p_member_ids?: string[]
          p_tournament_id?: string
        }
        Returns: {
          club_id: string
          club_name: string
          contactable: boolean
          full_name: string
          member_id: string
        }[]
      }
      tournament_invite_member_ids: {
        Args: {
          p_club_id?: string
          p_club_ids?: string[]
          p_scope?: string
          p_tournament_id?: string
        }
        Returns: {
          club_id: string
          member_id: string
        }[]
      }
      tournament_invite_member_names: {
        Args: { p_member_ids: string[]; p_tournament_id: string }
        Returns: {
          club_name: string
          display_name: string
          member_id: string
          reachable: boolean
        }[]
      }
      tournament_invite_members_for_club: {
        Args: {
          p_club_id: string
          p_scope_club_id?: string
          p_tournament_id: string
        }
        Returns: {
          club_id: string
          club_name: string
          display_name: string
          gender: string
          invite_status: string
          is_own_club: boolean
          is_user: boolean
          ladder_position: number
          member_id: string
          ranking_points: number
        }[]
      }
      tournament_invite_payment_context: {
        Args: { p_token: string; p_user_id?: string; p_verify?: string }
        Returns: Json
      }
      tournament_invite_save_contact: {
        Args: {
          p_email: string
          p_phone: string
          p_token: string
          p_verify: string
        }
        Returns: Json
      }
      tournament_invite_scope_tree: {
        Args: { p_club_id?: string; p_scope?: string; p_tournament_id?: string }
        Returns: {
          association_id: string
          association_name: string
          club_id: string
          club_name: string
          email_count: number
          has_members: boolean
          is_own_club: boolean
          member_count: number
          registered_count: number
        }[]
      }
      tournament_join_claim: {
        Args: {
          p_champ_id: string
          p_member_id: string
          p_nsa_number?: string
          p_phone?: string
        }
        Returns: Json
      }
      tournament_join_club_ids: {
        Args: { p_champ_id: string }
        Returns: {
          club_id: string
        }[]
      }
      tournament_join_context: { Args: { p_champ_id: string }; Returns: Json }
      tournament_join_enter: {
        Args: { p_champ_id: string; p_member_id: string }
        Returns: Json
      }
      tournament_join_find_member: {
        Args: { p_champ_id: string; p_club_id: string; p_query: string }
        Returns: Json
      }
      tournament_join_issue_activation: {
        Args: { p_champ_id: string; p_email?: string; p_member_id: string }
        Returns: Json
      }
      tournament_join_pending_claims: {
        Args: { p_champ_id: string }
        Returns: Json
      }
      tournament_join_register: {
        Args: {
          p_champ_id: string
          p_club_id: string
          p_email?: string
          p_gender: string
          p_kind: string
          p_name: string
          p_phone?: string
        }
        Returns: Json
      }
      tournament_join_review_claim: {
        Args: { p_approve: boolean; p_claim_id: string }
        Returns: Json
      }
      tournament_league_division_for: {
        Args: { p_champ_id: string; p_member_id: string }
        Returns: number
      }
      tournament_member_lookup: {
        Args: { p_champ_id: string; p_last4: string; p_member_number: string }
        Returns: Json
      }
      tournament_member_names: {
        Args: { p_champ_id: string }
        Returns: {
          club_member_number: string
          id: string
          name: string
        }[]
      }
      tournament_owner_entity: {
        Args: { p_tournament_id: string }
        Returns: {
          owner_kind: string
          owner_name: string
          owner_org_id: string
        }[]
      }
      tournament_pair_list: { Args: { p_champ_id: string }; Returns: Json }
      tournament_public_summary: { Args: { p_champ_id: string }; Returns: Json }
      tournament_withdrawal_deadline: {
        Args: { p_cutoff_days: number; p_start_date: string }
        Returns: string
      }
      unaccent_safe: { Args: { _t: string }; Returns: string }
      unarchive_club_season: {
        Args: {
          _association_id?: string
          _club_id: string
          _season_year: number
        }
        Returns: number
      }
      unlink_booking_from_champ_match: {
        Args: { p_match_id: string }
        Returns: Json
      }
      unschedule_champ_match: { Args: { p_match_id: string }; Returns: Json }
      validate_challenge_gender_group: {
        Args: { _a: string; _b: string; _club_id: string }
        Returns: boolean
      }
      viewer_is_opposing_captain_for_registration: {
        Args: {
          _reg_club_member_id: string
          _reg_league_id: string
          _viewer_user_id: string
        }
        Returns: boolean
      }
      visitor_charge_court_fee: {
        Args: { p_booking_id: string }
        Returns: boolean
      }
      visitor_fee_booking_check: {
        Args: {
          _booking_id: string
          _club_id: string
          _club_member_id: string
          _date: string
          _start_time: string
        }
        Returns: Json
      }
      visitor_fee_due: {
        Args: {
          _club_id: string
          _club_member_id: string
          _date: string
          _exclude_booking: string
          _start_time: string
        }
        Returns: number
      }
      visitor_fee_prepay_active: {
        Args: { _club_id: string }
        Returns: boolean
      }
      visitor_fee_prepayment_settle: {
        Args: { _id: string; _reference: string; _session_id: string }
        Returns: boolean
      }
      visitor_fee_prepayment_start: {
        Args: {
          _booking_id: string
          _club_id: string
          _club_member_id: string
          _court_id: number
          _date: string
          _guest_name: string
          _start_time: string
        }
        Returns: Json
      }
      visitor_pass_duration: { Args: { p_kind: string }; Returns: string }
      visitor_pass_sync: {
        Args: { p_pass_id: string }
        Returns: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          club_id: string
          club_member_id: string
          created_at: string
          fee_category_id: string | null
          fee_payment_id: string | null
          id: string
          pass_kind: string
          status: string
          updated_at: string
          valid_from: string | null
          valid_until: string | null
        }
        SetofOptions: {
          from: "*"
          to: "club_visitor_passes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      visitor_purchase_pass: {
        Args: { p_club_member_id: string; p_pass_kind: string }
        Returns: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          club_id: string
          club_member_id: string
          created_at: string
          fee_category_id: string | null
          fee_payment_id: string | null
          id: string
          pass_kind: string
          status: string
          updated_at: string
          valid_from: string | null
          valid_until: string | null
        }
        SetofOptions: {
          from: "*"
          to: "club_visitor_passes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      welcome_template_email_body: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      whatsapp_rate: {
        Args: { _category?: string; _club_id: string }
        Returns: number
      }
      wifi_fee_for_club: {
        Args: { _club_id: string }
        Returns: {
          amount: number
          label: string
        }[]
      }
      withdraw_tournament_category_public: {
        Args: { p_group_number: number; p_token: string; p_verify?: string }
        Returns: Json
      }
      withdraw_tournament_entry_public: {
        Args: { p_token: string; p_verify?: string }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
      club_member_role: "captain" | "admin" | "member" | "visitor" | "staff"
      gl_account:
        | "debtors"
        | "fee_income"
        | "bank"
        | "creditors"
        | "bar_income"
        | "bar_expense"
        | "bank_current"
        | "cash"
        | "membership_income"
        | "league_fees_income"
        | "national_body_income"
        | "league_fees_expense"
        | "national_body_expense"
        | "maintenance"
        | "electricity"
        | "rent"
        | "bank_charges"
        | "gateway_fees"
        | "general_expense"
        | "association_payable"
        | "tournament_income"
        | "light_fees_income"
        | "member_credits"
        | "opening_balance_equity"
        | "cleaning_services"
        | "wifi_income"
        | "security"
        | "visitor_income"
        | "bar_stock_loss"
        | "bar_stock_gain"
        | "bar_stock_on_hand"
        | "shop_income"
        | "shop_expense"
        | "bar_cost_of_sales"
        | "shop_cost_of_sales"
        | "club_stock_expense"
        | "squashhub_subscription"
        | "internet_software"
        | "salary_wages"
        | "other_assets"
        | "free_court_lights"
        | "early_payment_bonus"
      integration_provider:
        | "strava"
        | "apple_health"
        | "samsung_health"
        | "garmin"
      member_status: "active" | "suspended" | "resigned"
      member_suspension_status:
        | "active"
        | "warning"
        | "suspended"
        | "manual_hold"
      org_admin_role:
        | "super_admin"
        | "competition_admin"
        | "finance_admin"
        | "association_admin"
        | "tournament_director"
        | "league_admin"
        | "referee"
      org_kind: "national" | "association" | "club" | "zone" | "provincial"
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
      app_role: ["admin", "moderator", "user"],
      club_member_role: ["captain", "admin", "member", "visitor", "staff"],
      gl_account: [
        "debtors",
        "fee_income",
        "bank",
        "creditors",
        "bar_income",
        "bar_expense",
        "bank_current",
        "cash",
        "membership_income",
        "league_fees_income",
        "national_body_income",
        "league_fees_expense",
        "national_body_expense",
        "maintenance",
        "electricity",
        "rent",
        "bank_charges",
        "gateway_fees",
        "general_expense",
        "association_payable",
        "tournament_income",
        "light_fees_income",
        "member_credits",
        "opening_balance_equity",
        "cleaning_services",
        "wifi_income",
        "security",
        "visitor_income",
        "bar_stock_loss",
        "bar_stock_gain",
        "bar_stock_on_hand",
        "shop_income",
        "shop_expense",
        "bar_cost_of_sales",
        "shop_cost_of_sales",
        "club_stock_expense",
        "squashhub_subscription",
        "internet_software",
        "salary_wages",
        "other_assets",
        "free_court_lights",
        "early_payment_bonus",
      ],
      integration_provider: [
        "strava",
        "apple_health",
        "samsung_health",
        "garmin",
      ],
      member_status: ["active", "suspended", "resigned"],
      member_suspension_status: [
        "active",
        "warning",
        "suspended",
        "manual_hold",
      ],
      org_admin_role: [
        "super_admin",
        "competition_admin",
        "finance_admin",
        "association_admin",
        "tournament_director",
        "league_admin",
        "referee",
      ],
      org_kind: ["national", "association", "club", "zone", "provincial"],
    },
  },
} as const
