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
      analistas_pda: {
        Row: {
          atualizado_em: string
          cargo: string | null
          certificado_em: string | null
          cnpj: string | null
          company_id: string | null
          criado_em: string
          dados: NonNullable<Json>
          email: string | null
          empresa_informada: string | null
          id: string
          importacao: string | null
          nome: string
          telefone: string | null
          vinculo: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          cargo?: string | null
          certificado_em?: string | null
          cnpj?: string | null
          company_id?: string | null
          criado_em?: string
          dados?: NonNullable<Json>
          email?: string | null
          empresa_informada?: string | null
          id?: string
          importacao?: string | null
          nome: string
          telefone?: string | null
          vinculo?: string | null
        }
        Update: {
          atualizado_em?: string
          cargo?: string | null
          certificado_em?: string | null
          cnpj?: string | null
          company_id?: string | null
          criado_em?: string
          dados?: NonNullable<Json>
          email?: string | null
          empresa_informada?: string | null
          id?: string
          importacao?: string | null
          nome?: string
          telefone?: string | null
          vinculo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analistas_pda_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_chat_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          role: string
          thread_id: string
          tool_calls: Json | null
          tool_results: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          created_at?: string
          id?: string
          role: string
          thread_id: string
          tool_calls?: Json | null
          tool_results?: Json | null
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          role?: string
          thread_id?: string
          tool_calls?: Json | null
          tool_results?: Json | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "analytics_chat_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "analytics_chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_chat_threads: {
        Row: {
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      automacao_execucoes: {
        Row: {
          automacao_id: string
          chave: string
          created_at: string
          cursor: Json | null
          entidade: string
          erro: string | null
          id: string
          log: NonNullable<Json>
          passo_atual: number
          proxima_em: string
          registro_id: string
          status: string
          teste: boolean
          titulo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          automacao_id: string
          chave?: string
          created_at?: string
          cursor?: Json | null
          entidade: string
          erro?: string | null
          id?: string
          log?: NonNullable<Json>
          passo_atual?: number
          proxima_em?: string
          registro_id: string
          status?: string
          teste?: boolean
          titulo?: string | null
          updated_at?: string
        }
        Update: {
          automacao_id?: string
          chave?: string
          created_at?: string
          cursor?: Json | null
          entidade?: string
          erro?: string | null
          id?: string
          log?: NonNullable<Json>
          passo_atual?: number
          proxima_em?: string
          registro_id?: string
          status?: string
          teste?: boolean
          titulo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "automacao_execucoes_automacao_id_fkey"
            columns: ["automacao_id"]
            isOneToOne: false
            referencedRelation: "automacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      automacoes: {
        Row: {
          atualizado_por: string | null
          cenario: string | null
          condicoes: NonNullable<Json>
          created_at: string
          criada_com_ia: boolean
          criado_por: string | null
          descricao: string
          estado: string
          gatilho: NonNullable<Json>
          id: string
          limite_diario: number
          nome: string
          passos: NonNullable<Json>
          plano_id: string | null
          ultimo_check: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          atualizado_por?: string | null
          cenario?: string | null
          condicoes?: NonNullable<Json>
          created_at?: string
          criada_com_ia?: boolean
          criado_por?: string | null
          descricao?: string
          estado?: string
          gatilho: NonNullable<Json>
          id?: string
          limite_diario?: number
          nome: string
          passos: NonNullable<Json>
          plano_id?: string | null
          ultimo_check?: string | null
          updated_at?: string
        }
        Update: {
          atualizado_por?: string | null
          cenario?: string | null
          condicoes?: NonNullable<Json>
          created_at?: string
          criada_com_ia?: boolean
          criado_por?: string | null
          descricao?: string
          estado?: string
          gatilho?: NonNullable<Json>
          id?: string
          limite_diario?: number
          nome?: string
          passos?: NonNullable<Json>
          plano_id?: string | null
          ultimo_check?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "automacoes_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "mkt_planos"
            referencedColumns: ["id"]
          },
        ]
      }
      backup_leads_empresa_sicredi: {
        Row: {
          company_id_antes: string | null
          company_id_depois: string | null
          em: string | null
          lead_id: string
        }
        ComputedFields: never
        Insert: {
          company_id_antes?: string | null
          company_id_depois?: string | null
          em?: string | null
          lead_id: string
        }
        Update: {
          company_id_antes?: string | null
          company_id_depois?: string | null
          em?: string | null
          lead_id?: string
        }
        Relationships: []
      }
      backup_valores_negocios: {
        Row: {
          amount_antes: number | null
          amount_depois: number | null
          company_antes: string | null
          company_depois: string | null
          conferir: boolean | null
          deal_id: string
          em: string | null
          motivo: string | null
        }
        ComputedFields: never
        Insert: {
          amount_antes?: number | null
          amount_depois?: number | null
          company_antes?: string | null
          company_depois?: string | null
          conferir?: boolean | null
          deal_id: string
          em?: string | null
          motivo?: string | null
        }
        Update: {
          amount_antes?: number | null
          amount_depois?: number | null
          company_antes?: string | null
          company_depois?: string | null
          conferir?: boolean | null
          deal_id?: string
          em?: string | null
          motivo?: string | null
        }
        Relationships: []
      }
      backup_wa_duplicados_20261128: {
        Row: {
          linha: Json | null
          tipo: string | null
        }
        ComputedFields: never
        Insert: {
          linha?: Json | null
          tipo?: string | null
        }
        Update: {
          linha?: Json | null
          tipo?: string | null
        }
        Relationships: []
      }
      bkp_limpeza_f1_20261205_contacts: {
        Row: {
          analista_certificado_em: string | null
          analista_pda: boolean | null
          ativo: boolean | null
          cargo: string | null
          cidade: string | null
          company_id: string | null
          created_at: string | null
          created_at_original: string | null
          created_by: string | null
          cs_owner_original: string | null
          departamento: string | null
          dor_interesse: string | null
          email: string | null
          emails: string[] | null
          estado: string | null
          fonte_original: string | null
          fonte_recente_original: string | null
          hubspot_id: string | null
          id: string | null
          interesse: string | null
          last_activity_original: string | null
          lifecycle: string | null
          linkedin_url: string | null
          modulos: string[] | null
          nome: string | null
          owner_original: string | null
          phones: string[] | null
          provenance: Json | null
          rd_contact_id: string | null
          sdr_original: string | null
          sdr_user_id: string | null
          telefone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          analista_certificado_em?: string | null
          analista_pda?: boolean | null
          ativo?: boolean | null
          cargo?: string | null
          cidade?: string | null
          company_id?: string | null
          created_at?: string | null
          created_at_original?: string | null
          created_by?: string | null
          cs_owner_original?: string | null
          departamento?: string | null
          dor_interesse?: string | null
          email?: string | null
          emails?: string[] | null
          estado?: string | null
          fonte_original?: string | null
          fonte_recente_original?: string | null
          hubspot_id?: string | null
          id?: string | null
          interesse?: string | null
          last_activity_original?: string | null
          lifecycle?: string | null
          linkedin_url?: string | null
          modulos?: string[] | null
          nome?: string | null
          owner_original?: string | null
          phones?: string[] | null
          provenance?: Json | null
          rd_contact_id?: string | null
          sdr_original?: string | null
          sdr_user_id?: string | null
          telefone?: string | null
          updated_at?: string | null
        }
        Update: {
          analista_certificado_em?: string | null
          analista_pda?: boolean | null
          ativo?: boolean | null
          cargo?: string | null
          cidade?: string | null
          company_id?: string | null
          created_at?: string | null
          created_at_original?: string | null
          created_by?: string | null
          cs_owner_original?: string | null
          departamento?: string | null
          dor_interesse?: string | null
          email?: string | null
          emails?: string[] | null
          estado?: string | null
          fonte_original?: string | null
          fonte_recente_original?: string | null
          hubspot_id?: string | null
          id?: string | null
          interesse?: string | null
          last_activity_original?: string | null
          lifecycle?: string | null
          linkedin_url?: string | null
          modulos?: string[] | null
          nome?: string | null
          owner_original?: string | null
          phones?: string[] | null
          provenance?: Json | null
          rd_contact_id?: string | null
          sdr_original?: string | null
          sdr_user_id?: string | null
          telefone?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      bkp_limpeza_f1_20261205_cs_contacts: {
        Row: {
          analista_certificado_em: string | null
          analista_pda: boolean | null
          ativo_no_cliente: boolean | null
          cargo: string | null
          client_uid: string | null
          contact_id: string | null
          created_at: string | null
          email: string | null
          id: string | null
          modulos_vinculados: string[] | null
          nome: string | null
          origem_detecao:
            | Database["public"]["Enums"]["cs_contact_origin"]
            | null
          phone_key: string | null
          rd_contact_id: string | null
          tags: string[] | null
          updated_at: string | null
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          analista_certificado_em?: string | null
          analista_pda?: boolean | null
          ativo_no_cliente?: boolean | null
          cargo?: string | null
          client_uid?: string | null
          contact_id?: string | null
          created_at?: string | null
          email?: string | null
          id?: string | null
          modulos_vinculados?: string[] | null
          nome?: string | null
          origem_detecao?:
            | Database["public"]["Enums"]["cs_contact_origin"]
            | null
          phone_key?: string | null
          rd_contact_id?: string | null
          tags?: string[] | null
          updated_at?: string | null
          whatsapp?: string | null
        }
        Update: {
          analista_certificado_em?: string | null
          analista_pda?: boolean | null
          ativo_no_cliente?: boolean | null
          cargo?: string | null
          client_uid?: string | null
          contact_id?: string | null
          created_at?: string | null
          email?: string | null
          id?: string | null
          modulos_vinculados?: string[] | null
          nome?: string | null
          origem_detecao?:
            | Database["public"]["Enums"]["cs_contact_origin"]
            | null
          phone_key?: string | null
          rd_contact_id?: string | null
          tags?: string[] | null
          updated_at?: string | null
          whatsapp?: string | null
        }
        Relationships: []
      }
      bkp_limpeza_f1_20261205_ids: {
        Row: {
          id: string
          tier: string
        }
        ComputedFields: never
        Insert: {
          id: string
          tier: string
        }
        Update: {
          id?: string
          tier?: string
        }
        Relationships: []
      }
      bkp_limpeza_f2_20261207_ids: {
        Row: {
          acao: string
          categorias: string | null
          company_name: string | null
          id: string
          lead_type: string | null
          motivos_exclusao: string | null
          no_mapeamento: boolean
          nome: string | null
          oculto_sdr_antes: boolean
        }
        ComputedFields: never
        Insert: {
          acao: string
          categorias?: string | null
          company_name?: string | null
          id: string
          lead_type?: string | null
          motivos_exclusao?: string | null
          no_mapeamento: boolean
          nome?: string | null
          oculto_sdr_antes: boolean
        }
        Update: {
          acao?: string
          categorias?: string | null
          company_name?: string | null
          id?: string
          lead_type?: string | null
          motivos_exclusao?: string | null
          no_mapeamento?: boolean
          nome?: string | null
          oculto_sdr_antes?: boolean
        }
        Relationships: []
      }
      bkp_limpeza_f2_20261207_leads: {
        Row: {
          ad_name: string | null
          approach_result: string | null
          assigned_to: string | null
          bant: Json | null
          cadence_started_at: string | null
          cadence_status: string | null
          cadence_track: string | null
          campaign: string | null
          channel: string | null
          company_description: string | null
          company_id: string | null
          company_linkedin: string | null
          company_location: string | null
          company_name: string | null
          company_segment: string | null
          company_size: string | null
          company_summary: string | null
          company_website: string | null
          contact_id: string | null
          converted_at: string | null
          created_at: string | null
          deal_id: string | null
          demo_free: boolean | null
          email: string | null
          enriched_at: string | null
          enrichment_status:
            | Database["public"]["Enums"]["enrichment_status"]
            | null
          executivo_id: string | null
          exemplo: boolean | null
          first_approach_at: string | null
          form_name: string | null
          form_payload: Json | null
          icp_signals: Json | null
          id: string | null
          last_action_at: string | null
          last_touch_at: string | null
          last_touch_channel: string | null
          last_touch_outcome: string | null
          lead_type: string | null
          linkedin_company_size: string | null
          linkedin_url: string | null
          lost_reason: string | null
          meeting_at: string | null
          meeting_booked_at: string | null
          meeting_duration_min: number | null
          meeting_handoff: string | null
          meeting_invite_sent_at: string | null
          meeting_invite_sequence: number | null
          meeting_invite_uid: string | null
          meeting_qualificada_por: string | null
          meeting_realizada_em: string | null
          meeting_resultado: string | null
          meeting_temperatura: string | null
          mkt_ativo_id: string | null
          name: string | null
          next_action: string | null
          next_follow_up_at: string | null
          oculto_sdr: boolean | null
          original_company_name: string | null
          phone: string | null
          phone_key: string | null
          position: string | null
          priority: Database["public"]["Enums"]["lead_priority"] | null
          probable_pain: string | null
          rd_contact_id: string | null
          rd_deal_id: string | null
          rd_marketing_id: string | null
          rd_mkt_historico_em: string | null
          rd_org_id: string | null
          rd_owner: string | null
          rd_pipeline: string | null
          rd_status: string | null
          score: number | null
          sem_ia_automatica: boolean | null
          source: string | null
          stage_entered_at: string | null
          stage_id: string | null
          touch_count: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          ad_name?: string | null
          approach_result?: string | null
          assigned_to?: string | null
          bant?: Json | null
          cadence_started_at?: string | null
          cadence_status?: string | null
          cadence_track?: string | null
          campaign?: string | null
          channel?: string | null
          company_description?: string | null
          company_id?: string | null
          company_linkedin?: string | null
          company_location?: string | null
          company_name?: string | null
          company_segment?: string | null
          company_size?: string | null
          company_summary?: string | null
          company_website?: string | null
          contact_id?: string | null
          converted_at?: string | null
          created_at?: string | null
          deal_id?: string | null
          demo_free?: boolean | null
          email?: string | null
          enriched_at?: string | null
          enrichment_status?:
            | Database["public"]["Enums"]["enrichment_status"]
            | null
          executivo_id?: string | null
          exemplo?: boolean | null
          first_approach_at?: string | null
          form_name?: string | null
          form_payload?: Json | null
          icp_signals?: Json | null
          id?: string | null
          last_action_at?: string | null
          last_touch_at?: string | null
          last_touch_channel?: string | null
          last_touch_outcome?: string | null
          lead_type?: string | null
          linkedin_company_size?: string | null
          linkedin_url?: string | null
          lost_reason?: string | null
          meeting_at?: string | null
          meeting_booked_at?: string | null
          meeting_duration_min?: number | null
          meeting_handoff?: string | null
          meeting_invite_sent_at?: string | null
          meeting_invite_sequence?: number | null
          meeting_invite_uid?: string | null
          meeting_qualificada_por?: string | null
          meeting_realizada_em?: string | null
          meeting_resultado?: string | null
          meeting_temperatura?: string | null
          mkt_ativo_id?: string | null
          name?: string | null
          next_action?: string | null
          next_follow_up_at?: string | null
          oculto_sdr?: boolean | null
          original_company_name?: string | null
          phone?: string | null
          phone_key?: string | null
          position?: string | null
          priority?: Database["public"]["Enums"]["lead_priority"] | null
          probable_pain?: string | null
          rd_contact_id?: string | null
          rd_deal_id?: string | null
          rd_marketing_id?: string | null
          rd_mkt_historico_em?: string | null
          rd_org_id?: string | null
          rd_owner?: string | null
          rd_pipeline?: string | null
          rd_status?: string | null
          score?: number | null
          sem_ia_automatica?: boolean | null
          source?: string | null
          stage_entered_at?: string | null
          stage_id?: string | null
          touch_count?: number | null
          updated_at?: string | null
        }
        Update: {
          ad_name?: string | null
          approach_result?: string | null
          assigned_to?: string | null
          bant?: Json | null
          cadence_started_at?: string | null
          cadence_status?: string | null
          cadence_track?: string | null
          campaign?: string | null
          channel?: string | null
          company_description?: string | null
          company_id?: string | null
          company_linkedin?: string | null
          company_location?: string | null
          company_name?: string | null
          company_segment?: string | null
          company_size?: string | null
          company_summary?: string | null
          company_website?: string | null
          contact_id?: string | null
          converted_at?: string | null
          created_at?: string | null
          deal_id?: string | null
          demo_free?: boolean | null
          email?: string | null
          enriched_at?: string | null
          enrichment_status?:
            | Database["public"]["Enums"]["enrichment_status"]
            | null
          executivo_id?: string | null
          exemplo?: boolean | null
          first_approach_at?: string | null
          form_name?: string | null
          form_payload?: Json | null
          icp_signals?: Json | null
          id?: string | null
          last_action_at?: string | null
          last_touch_at?: string | null
          last_touch_channel?: string | null
          last_touch_outcome?: string | null
          lead_type?: string | null
          linkedin_company_size?: string | null
          linkedin_url?: string | null
          lost_reason?: string | null
          meeting_at?: string | null
          meeting_booked_at?: string | null
          meeting_duration_min?: number | null
          meeting_handoff?: string | null
          meeting_invite_sent_at?: string | null
          meeting_invite_sequence?: number | null
          meeting_invite_uid?: string | null
          meeting_qualificada_por?: string | null
          meeting_realizada_em?: string | null
          meeting_resultado?: string | null
          meeting_temperatura?: string | null
          mkt_ativo_id?: string | null
          name?: string | null
          next_action?: string | null
          next_follow_up_at?: string | null
          oculto_sdr?: boolean | null
          original_company_name?: string | null
          phone?: string | null
          phone_key?: string | null
          position?: string | null
          priority?: Database["public"]["Enums"]["lead_priority"] | null
          probable_pain?: string | null
          rd_contact_id?: string | null
          rd_deal_id?: string | null
          rd_marketing_id?: string | null
          rd_mkt_historico_em?: string | null
          rd_org_id?: string | null
          rd_owner?: string | null
          rd_pipeline?: string | null
          rd_status?: string | null
          score?: number | null
          sem_ia_automatica?: boolean | null
          source?: string | null
          stage_entered_at?: string | null
          stage_id?: string | null
          touch_count?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      ca_clientes: {
        Row: {
          ativo: boolean | null
          ca_alterado_em: string | null
          cliente_id: string
          company_id: string | null
          detalhe_em: string | null
          documento: string | null
          email: string | null
          emails_cobranca: string[]
          endereco: Json | null
          inscricao_estadual: string | null
          inscricao_municipal: string | null
          nome: string | null
          observacoes: string | null
          outros_contatos: NonNullable<Json>
          telefone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          ca_alterado_em?: string | null
          cliente_id: string
          company_id?: string | null
          detalhe_em?: string | null
          documento?: string | null
          email?: string | null
          emails_cobranca?: string[]
          endereco?: Json | null
          inscricao_estadual?: string | null
          inscricao_municipal?: string | null
          nome?: string | null
          observacoes?: string | null
          outros_contatos?: NonNullable<Json>
          telefone?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean | null
          ca_alterado_em?: string | null
          cliente_id?: string
          company_id?: string | null
          detalhe_em?: string | null
          documento?: string | null
          email?: string | null
          emails_cobranca?: string[]
          endereco?: Json | null
          inscricao_estadual?: string | null
          inscricao_municipal?: string | null
          nome?: string | null
          observacoes?: string | null
          outros_contatos?: NonNullable<Json>
          telefone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ca_clientes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      ca_notas: {
        Row: {
          company_id: string | null
          data_competencia: string | null
          documento_cliente: string | null
          id: string
          id_venda: string | null
          motivo_cancelamento: string | null
          nome_cliente: string | null
          numero_nfse: string | null
          numero_venda: string | null
          status: string | null
          synced_at: string
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          data_competencia?: string | null
          documento_cliente?: string | null
          id: string
          id_venda?: string | null
          motivo_cancelamento?: string | null
          nome_cliente?: string | null
          numero_nfse?: string | null
          numero_venda?: string | null
          status?: string | null
          synced_at?: string
          valor?: number | null
        }
        Update: {
          company_id?: string | null
          data_competencia?: string | null
          documento_cliente?: string | null
          id?: string
          id_venda?: string | null
          motivo_cancelamento?: string | null
          nome_cliente?: string | null
          numero_nfse?: string | null
          numero_venda?: string | null
          status?: string | null
          synced_at?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ca_notas_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      ca_receber: {
        Row: {
          cliente_id: string | null
          cliente_nome: string | null
          company_id: string | null
          data_alteracao: string | null
          data_vencimento: string | null
          descricao: string | null
          id: string
          nao_pago: number | null
          pago: number | null
          status: string | null
          synced_at: string
          total: number | null
        }
        ComputedFields: never
        Insert: {
          cliente_id?: string | null
          cliente_nome?: string | null
          company_id?: string | null
          data_alteracao?: string | null
          data_vencimento?: string | null
          descricao?: string | null
          id: string
          nao_pago?: number | null
          pago?: number | null
          status?: string | null
          synced_at?: string
          total?: number | null
        }
        Update: {
          cliente_id?: string | null
          cliente_nome?: string | null
          company_id?: string | null
          data_alteracao?: string | null
          data_vencimento?: string | null
          descricao?: string | null
          id?: string
          nao_pago?: number | null
          pago?: number | null
          status?: string | null
          synced_at?: string
          total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ca_receber_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      ca_vendas: {
        Row: {
          cliente_id: string | null
          cliente_nome: string | null
          company_id: string | null
          data: string | null
          data_alteracao: string | null
          id: string
          numero: number | null
          situacao: string | null
          synced_at: string
          total: number | null
        }
        ComputedFields: never
        Insert: {
          cliente_id?: string | null
          cliente_nome?: string | null
          company_id?: string | null
          data?: string | null
          data_alteracao?: string | null
          id: string
          numero?: number | null
          situacao?: string | null
          synced_at?: string
          total?: number | null
        }
        Update: {
          cliente_id?: string | null
          cliente_nome?: string | null
          company_id?: string | null
          data?: string | null
          data_alteracao?: string | null
          id?: string
          numero?: number | null
          situacao?: string | null
          synced_at?: string
          total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ca_vendas_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      cache_calculos: {
        Row: {
          atualizado_em: string
          chave: string
          impressao: string
          valor: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          chave: string
          impressao: string
          valor: NonNullable<Json>
        }
        Update: {
          atualizado_em?: string
          chave?: string
          impressao?: string
          valor?: NonNullable<Json>
        }
        Relationships: []
      }
      comissao_eventos: {
        Row: {
          acao: string
          antes: Json | null
          autor: string | null
          created_at: string
          depois: Json | null
          fechamento_id: string
          id: number
        }
        ComputedFields: never
        Insert: {
          acao: string
          antes?: Json | null
          autor?: string | null
          created_at?: string
          depois?: Json | null
          fechamento_id: string
          id?: never
        }
        Update: {
          acao?: string
          antes?: Json | null
          autor?: string | null
          created_at?: string
          depois?: Json | null
          fechamento_id?: string
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "comissao_eventos_fechamento_id_fkey"
            columns: ["fechamento_id"]
            isOneToOne: false
            referencedRelation: "comissao_fechamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      comissao_fechamentos: {
        Row: {
          aprovado_em: string | null
          comissao_produto: number
          comissao_servico: number
          contestacao: string | null
          created_at: string
          enviado_em: string | null
          fechado_em: string | null
          fechado_por: string | null
          id: string
          mes: string
          meta_produto: number
          meta_self_guru: number
          meta_servico: number
          metas: Json | null
          realizado_produto: number
          realizado_self_guru: number
          realizado_servico: number
          sem_tipo: number
          status: string
          super_meta: number
          total: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          aprovado_em?: string | null
          comissao_produto?: number
          comissao_servico?: number
          contestacao?: string | null
          created_at?: string
          enviado_em?: string | null
          fechado_em?: string | null
          fechado_por?: string | null
          id?: string
          mes: string
          meta_produto?: number
          meta_self_guru?: number
          meta_servico?: number
          metas?: Json | null
          realizado_produto?: number
          realizado_self_guru?: number
          realizado_servico?: number
          sem_tipo?: number
          status?: string
          super_meta?: number
          total?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          aprovado_em?: string | null
          comissao_produto?: number
          comissao_servico?: number
          contestacao?: string | null
          created_at?: string
          enviado_em?: string | null
          fechado_em?: string | null
          fechado_por?: string | null
          id?: string
          mes?: string
          meta_produto?: number
          meta_self_guru?: number
          meta_servico?: number
          metas?: Json | null
          realizado_produto?: number
          realizado_self_guru?: number
          realizado_servico?: number
          sem_tipo?: number
          status?: string
          super_meta?: number
          total?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      comissao_linhas: {
        Row: {
          ajuste_motivo: string | null
          cliente: string | null
          cliente_novo: boolean | null
          conferida: boolean
          created_at: string
          deal_id: string | null
          escopo: string | null
          excluida: boolean
          fechamento_id: string
          id: string
          item: string
          marca: string | null
          origem: string
          parcelas: number | null
          quantidade: number | null
          tipo: string | null
          updated_at: string
          valor_considerado: number
          valor_original: number
        }
        ComputedFields: never
        Insert: {
          ajuste_motivo?: string | null
          cliente?: string | null
          cliente_novo?: boolean | null
          conferida?: boolean
          created_at?: string
          deal_id?: string | null
          escopo?: string | null
          excluida?: boolean
          fechamento_id: string
          id?: string
          item: string
          marca?: string | null
          origem?: string
          parcelas?: number | null
          quantidade?: number | null
          tipo?: string | null
          updated_at?: string
          valor_considerado?: number
          valor_original?: number
        }
        Update: {
          ajuste_motivo?: string | null
          cliente?: string | null
          cliente_novo?: boolean | null
          conferida?: boolean
          created_at?: string
          deal_id?: string | null
          escopo?: string | null
          excluida?: boolean
          fechamento_id?: string
          id?: string
          item?: string
          marca?: string | null
          origem?: string
          parcelas?: number | null
          quantidade?: number | null
          tipo?: string | null
          updated_at?: string
          valor_considerado?: number
          valor_original?: number
        }
        Relationships: [
          {
            foreignKeyName: "comissao_linhas_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comissao_linhas_fechamento_id_fkey"
            columns: ["fechamento_id"]
            isOneToOne: false
            referencedRelation: "comissao_fechamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      comissao_regras: {
        Row: {
          ano: number
          base_pct: number
          faixas: NonNullable<Json>
          meta_self_guru_mensal: number
          super_meta_soma: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          ano: number
          base_pct?: number
          faixas?: NonNullable<Json>
          meta_self_guru_mensal?: number
          super_meta_soma?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          ano?: number
          base_pct?: number
          faixas?: NonNullable<Json>
          meta_self_guru_mensal?: number
          super_meta_soma?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      commercial_goals: {
        Row: {
          created_at: string
          created_by: string | null
          escopo: string
          id: string
          meta_agendas: number | null
          meta_contatos: number | null
          meta_produto: number | null
          meta_propostas: number | null
          meta_quantidade: number
          meta_servico: number | null
          meta_valor: number
          observacao: string | null
          periodo: string
          pipeline_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          escopo?: string
          id?: string
          meta_agendas?: number | null
          meta_contatos?: number | null
          meta_produto?: number | null
          meta_propostas?: number | null
          meta_quantidade?: number
          meta_servico?: number | null
          meta_valor?: number
          observacao?: string | null
          periodo: string
          pipeline_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          escopo?: string
          id?: string
          meta_agendas?: number | null
          meta_contatos?: number | null
          meta_produto?: number | null
          meta_propostas?: number | null
          meta_quantidade?: number
          meta_servico?: number | null
          meta_valor?: number
          observacao?: string | null
          periodo?: string
          pipeline_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commercial_goals_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          absorvido_por: string | null
          analista_pda_declarado: boolean
          arquivado_em: string | null
          ativo: boolean
          cep: string | null
          cidade: string | null
          cnpj: string | null
          created_at: string
          created_at_original: string | null
          created_by: string | null
          dominio: string | null
          estado: string | null
          exemplo: boolean
          fonte_original: string | null
          hubspot_id: string | null
          id: string
          indicado_por: string | null
          iss_categoria_especial: boolean | null
          lifecycle: string | null
          lifecycle_manual: string | null
          lifecycle_manual_em: string | null
          lifecycle_manual_motivo: string | null
          lifecycle_manual_por: string | null
          linkedin_url: string | null
          nome: string
          nome_normalizado: string | null
          num_funcionarios: number | null
          owner_original: string | null
          owner_user_id: string | null
          pais: string | null
          parent_company_id: string | null
          pendencia_financeira: string | null
          porte: string | null
          provenance: NonNullable<Json>
          rd_org_id: string | null
          regime_tributario: string | null
          rfm_seed: string | null
          sdr_original: string | null
          sdr_user_id: string | null
          segmento: string | null
          site_url: string | null
          telefone: string | null
          tipo_lead: Database["public"]["Enums"]["cs_client_type"]
          uid: string
          unidade_codigo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          absorvido_por?: string | null
          analista_pda_declarado?: boolean
          arquivado_em?: string | null
          ativo?: boolean
          cep?: string | null
          cidade?: string | null
          cnpj?: string | null
          created_at?: string
          created_at_original?: string | null
          created_by?: string | null
          dominio?: string | null
          estado?: string | null
          exemplo?: boolean
          fonte_original?: string | null
          hubspot_id?: string | null
          id?: string
          indicado_por?: string | null
          iss_categoria_especial?: boolean | null
          lifecycle?: string | null
          lifecycle_manual?: string | null
          lifecycle_manual_em?: string | null
          lifecycle_manual_motivo?: string | null
          lifecycle_manual_por?: string | null
          linkedin_url?: string | null
          nome: string
          nome_normalizado?: never
          num_funcionarios?: number | null
          owner_original?: string | null
          owner_user_id?: string | null
          pais?: string | null
          parent_company_id?: string | null
          pendencia_financeira?: string | null
          porte?: string | null
          provenance?: NonNullable<Json>
          rd_org_id?: string | null
          regime_tributario?: string | null
          rfm_seed?: string | null
          sdr_original?: string | null
          sdr_user_id?: string | null
          segmento?: string | null
          site_url?: string | null
          telefone?: string | null
          tipo_lead?: Database["public"]["Enums"]["cs_client_type"]
          uid: string
          unidade_codigo?: string | null
          updated_at?: string
        }
        Update: {
          absorvido_por?: string | null
          analista_pda_declarado?: boolean
          arquivado_em?: string | null
          ativo?: boolean
          cep?: string | null
          cidade?: string | null
          cnpj?: string | null
          created_at?: string
          created_at_original?: string | null
          created_by?: string | null
          dominio?: string | null
          estado?: string | null
          exemplo?: boolean
          fonte_original?: string | null
          hubspot_id?: string | null
          id?: string
          indicado_por?: string | null
          iss_categoria_especial?: boolean | null
          lifecycle?: string | null
          lifecycle_manual?: string | null
          lifecycle_manual_em?: string | null
          lifecycle_manual_motivo?: string | null
          lifecycle_manual_por?: string | null
          linkedin_url?: string | null
          nome?: string
          nome_normalizado?: never
          num_funcionarios?: number | null
          owner_original?: string | null
          owner_user_id?: string | null
          pais?: string | null
          parent_company_id?: string | null
          pendencia_financeira?: string | null
          porte?: string | null
          provenance?: NonNullable<Json>
          rd_org_id?: string | null
          regime_tributario?: string | null
          rfm_seed?: string | null
          sdr_original?: string | null
          sdr_user_id?: string | null
          segmento?: string | null
          site_url?: string | null
          telefone?: string | null
          tipo_lead?: Database["public"]["Enums"]["cs_client_type"]
          uid?: string
          unidade_codigo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "companies_absorvido_por_fkey"
            columns: ["absorvido_por"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "companies_parent_company_id_fkey"
            columns: ["parent_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_activities: {
        Row: {
          author_id: string | null
          company_id: string
          created_at: string
          descricao: string | null
          id: string
          occurred_at: string
          rd_activity_id: string | null
          rd_autor: string | null
          rd_funil: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          company_id: string
          created_at?: string
          descricao?: string | null
          id?: string
          occurred_at: string
          rd_activity_id?: string | null
          rd_autor?: string | null
          rd_funil?: string | null
          tipo: string
        }
        Update: {
          author_id?: string | null
          company_id?: string
          created_at?: string
          descricao?: string | null
          id?: string
          occurred_at?: string
          rd_activity_id?: string | null
          rd_autor?: string | null
          rd_funil?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_activities_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_contacts: {
        Row: {
          company_id: string
          contact_id: string
          created_at: string
          papel: string | null
          principal: boolean
        }
        ComputedFields: never
        Insert: {
          company_id: string
          contact_id: string
          created_at?: string
          papel?: string | null
          principal?: boolean
        }
        Update: {
          company_id?: string
          contact_id?: string
          created_at?: string
          papel?: string | null
          principal?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "company_contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      company_faturamento: {
        Row: {
          aceita_parcelamento: boolean | null
          codigo_webmais: string | null
          company_id: string
          created_at: string
          emails_nf: string[]
          exige_oc: boolean | null
          ficha_recebida_em: string | null
          ficha_url: string | null
          forma_pagamento: string | null
          inscricao_estadual: string | null
          inscricao_municipal: string | null
          janela_emissao_fim: number | null
          janela_emissao_inicio: number | null
          observacoes: string | null
          prazo_tipo: string | null
          prazo_valor: number | null
          regime_tributario: string | null
          retencao_cofins: number | null
          retencao_csll: number | null
          retencao_inss: number | null
          retencao_irrf: number | null
          retencao_iss: number | null
          retencao_pis: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          aceita_parcelamento?: boolean | null
          codigo_webmais?: string | null
          company_id: string
          created_at?: string
          emails_nf?: string[]
          exige_oc?: boolean | null
          ficha_recebida_em?: string | null
          ficha_url?: string | null
          forma_pagamento?: string | null
          inscricao_estadual?: string | null
          inscricao_municipal?: string | null
          janela_emissao_fim?: number | null
          janela_emissao_inicio?: number | null
          observacoes?: string | null
          prazo_tipo?: string | null
          prazo_valor?: number | null
          regime_tributario?: string | null
          retencao_cofins?: number | null
          retencao_csll?: number | null
          retencao_inss?: number | null
          retencao_irrf?: number | null
          retencao_iss?: number | null
          retencao_pis?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          aceita_parcelamento?: boolean | null
          codigo_webmais?: string | null
          company_id?: string
          created_at?: string
          emails_nf?: string[]
          exige_oc?: boolean | null
          ficha_recebida_em?: string | null
          ficha_url?: string | null
          forma_pagamento?: string | null
          inscricao_estadual?: string | null
          inscricao_municipal?: string | null
          janela_emissao_fim?: number | null
          janela_emissao_inicio?: number | null
          observacoes?: string | null
          prazo_tipo?: string | null
          prazo_valor?: number | null
          regime_tributario?: string | null
          retencao_cofins?: number | null
          retencao_csll?: number | null
          retencao_inss?: number | null
          retencao_irrf?: number | null
          retencao_iss?: number | null
          retencao_pis?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_faturamento_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_funis: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          entrou_em: string
          id: string
          observacao: string | null
          owner_user_id: string | null
          pipeline_id: string
          rd_deal_id: string | null
          stage_entered_at: string
          stage_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          entrou_em?: string
          id?: string
          observacao?: string | null
          owner_user_id?: string | null
          pipeline_id: string
          rd_deal_id?: string | null
          stage_entered_at?: string
          stage_id?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          entrou_em?: string
          id?: string
          observacao?: string | null
          owner_user_id?: string | null
          pipeline_id?: string
          rd_deal_id?: string | null
          stage_entered_at?: string
          stage_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_funis_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_funis_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_funis_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      contaazul_tokens: {
        Row: {
          access_token: string
          connected_at: string
          connected_by: string | null
          expires_at: string
          id: boolean
          refresh_token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          connected_at?: string
          connected_by?: string | null
          expires_at: string
          id?: boolean
          refresh_token: string
          updated_at?: string
        }
        Update: {
          access_token?: string
          connected_at?: string
          connected_by?: string | null
          expires_at?: string
          id?: boolean
          refresh_token?: string
          updated_at?: string
        }
        Relationships: []
      }
      contacts: {
        Row: {
          absorvido_por: string | null
          analista_certificado_em: string | null
          analista_pda: boolean
          arquivado_em: string | null
          ativo: boolean
          cargo: string | null
          cidade: string | null
          company_id: string | null
          created_at: string
          created_at_original: string | null
          created_by: string | null
          cs_owner_original: string | null
          departamento: string | null
          dor_interesse: string | null
          email: string | null
          emails: string[]
          estado: string | null
          fonte_original: string | null
          fonte_recente_original: string | null
          hubspot_id: string | null
          id: string
          interesse: string | null
          last_activity_original: string | null
          lifecycle: string | null
          linkedin_url: string | null
          modulos: string[]
          nome: string
          nota_interna: string | null
          nota_interna_em: string | null
          nota_interna_por: string | null
          owner_original: string | null
          owner_user_id: string | null
          papel: string | null
          phones: string[]
          provenance: NonNullable<Json>
          rd_contact_id: string | null
          sdr_original: string | null
          sdr_user_id: string | null
          telefone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          absorvido_por?: string | null
          analista_certificado_em?: string | null
          analista_pda?: boolean
          arquivado_em?: string | null
          ativo?: boolean
          cargo?: string | null
          cidade?: string | null
          company_id?: string | null
          created_at?: string
          created_at_original?: string | null
          created_by?: string | null
          cs_owner_original?: string | null
          departamento?: string | null
          dor_interesse?: string | null
          email?: string | null
          emails?: string[]
          estado?: string | null
          fonte_original?: string | null
          fonte_recente_original?: string | null
          hubspot_id?: string | null
          id?: string
          interesse?: string | null
          last_activity_original?: string | null
          lifecycle?: string | null
          linkedin_url?: string | null
          modulos?: string[]
          nome: string
          nota_interna?: string | null
          nota_interna_em?: string | null
          nota_interna_por?: string | null
          owner_original?: string | null
          owner_user_id?: string | null
          papel?: string | null
          phones?: string[]
          provenance?: NonNullable<Json>
          rd_contact_id?: string | null
          sdr_original?: string | null
          sdr_user_id?: string | null
          telefone?: string | null
          updated_at?: string
        }
        Update: {
          absorvido_por?: string | null
          analista_certificado_em?: string | null
          analista_pda?: boolean
          arquivado_em?: string | null
          ativo?: boolean
          cargo?: string | null
          cidade?: string | null
          company_id?: string | null
          created_at?: string
          created_at_original?: string | null
          created_by?: string | null
          cs_owner_original?: string | null
          departamento?: string | null
          dor_interesse?: string | null
          email?: string | null
          emails?: string[]
          estado?: string | null
          fonte_original?: string | null
          fonte_recente_original?: string | null
          hubspot_id?: string | null
          id?: string
          interesse?: string | null
          last_activity_original?: string | null
          lifecycle?: string | null
          linkedin_url?: string | null
          modulos?: string[]
          nome?: string
          nota_interna?: string | null
          nota_interna_em?: string | null
          nota_interna_por?: string | null
          owner_original?: string | null
          owner_user_id?: string | null
          papel?: string | null
          phones?: string[]
          provenance?: NonNullable<Json>
          rd_contact_id?: string | null
          sdr_original?: string | null
          sdr_user_id?: string | null
          telefone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_absorvido_por_fkey"
            columns: ["absorvido_por"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_solicitacoes: {
        Row: {
          assinado_em: string | null
          company_id: string | null
          compra: string | null
          contato_envio: string | null
          contrato_url: string | null
          created_at: string
          deal_id: string | null
          enviado_em: string | null
          ficha_url: string | null
          id: string
          modelo_compra: string | null
          observacoes: string | null
          proposta_url: string | null
          regras_parcelamento: string | null
          responsavel_id: string | null
          solicitado_por: string | null
          status: string
          tipo: string
          updated_at: string
          valor_bruto: number | null
          vencimento: string | null
        }
        ComputedFields: never
        Insert: {
          assinado_em?: string | null
          company_id?: string | null
          compra?: string | null
          contato_envio?: string | null
          contrato_url?: string | null
          created_at?: string
          deal_id?: string | null
          enviado_em?: string | null
          ficha_url?: string | null
          id?: string
          modelo_compra?: string | null
          observacoes?: string | null
          proposta_url?: string | null
          regras_parcelamento?: string | null
          responsavel_id?: string | null
          solicitado_por?: string | null
          status?: string
          tipo?: string
          updated_at?: string
          valor_bruto?: number | null
          vencimento?: string | null
        }
        Update: {
          assinado_em?: string | null
          company_id?: string | null
          compra?: string | null
          contato_envio?: string | null
          contrato_url?: string | null
          created_at?: string
          deal_id?: string | null
          enviado_em?: string | null
          ficha_url?: string | null
          id?: string
          modelo_compra?: string | null
          observacoes?: string | null
          proposta_url?: string | null
          regras_parcelamento?: string | null
          responsavel_id?: string | null
          solicitado_por?: string | null
          status?: string
          tipo?: string
          updated_at?: string
          valor_bruto?: number | null
          vencimento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contrato_solicitacoes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrato_solicitacoes_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_alerts: {
        Row: {
          agenda_type: string | null
          alert_type: string
          client_uid: string
          contact_type: string | null
          created_at: string
          follow_up_at: string | null
          id: string
          observation: string | null
          reason: string
          resolved_at: string | null
          resolved_by: string | null
          severity: string
          status: string
          updated_at: string
          whatsapp_answered: boolean | null
        }
        ComputedFields: never
        Insert: {
          agenda_type?: string | null
          alert_type: string
          client_uid: string
          contact_type?: string | null
          created_at?: string
          follow_up_at?: string | null
          id?: string
          observation?: string | null
          reason: string
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          updated_at?: string
          whatsapp_answered?: boolean | null
        }
        Update: {
          agenda_type?: string | null
          alert_type?: string
          client_uid?: string
          contact_type?: string | null
          created_at?: string
          follow_up_at?: string | null
          id?: string
          observation?: string | null
          reason?: string
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          updated_at?: string
          whatsapp_answered?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "cs_alerts_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
        ]
      }
      cs_ausencias: {
        Row: {
          criado_em: string
          criado_por: string | null
          fim: string
          id: string
          inicio: string
          motivo: string
          observacao: string | null
          substituto_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          criado_por?: string | null
          fim: string
          id?: string
          inicio: string
          motivo?: string
          observacao?: string | null
          substituto_id?: string | null
          user_id: string
        }
        Update: {
          criado_em?: string
          criado_por?: string | null
          fim?: string
          id?: string
          inicio?: string
          motivo?: string
          observacao?: string | null
          substituto_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      cs_cadence_tasks: {
        Row: {
          channel: string | null
          client_uid: string
          color: string
          created_at: string
          created_by: string | null
          done: boolean
          done_at: string | null
          done_by: string | null
          done_via: string | null
          evidence_event_id: string | null
          id: string
          notes: string | null
          owner_id: string | null
          title: string
          updated_at: string
          urgency: string
          week_start: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          channel?: string | null
          client_uid: string
          color?: string
          created_at?: string
          created_by?: string | null
          done?: boolean
          done_at?: string | null
          done_by?: string | null
          done_via?: string | null
          evidence_event_id?: string | null
          id?: string
          notes?: string | null
          owner_id?: string | null
          title?: string
          updated_at?: string
          urgency?: string
          week_start: string
          weekday?: number
        }
        Update: {
          channel?: string | null
          client_uid?: string
          color?: string
          created_at?: string
          created_by?: string | null
          done?: boolean
          done_at?: string | null
          done_by?: string | null
          done_via?: string | null
          evidence_event_id?: string | null
          id?: string
          notes?: string | null
          owner_id?: string | null
          title?: string
          updated_at?: string
          urgency?: string
          week_start?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "cs_cadence_tasks_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "cs_cadence_tasks_evidence_event_id_fkey"
            columns: ["evidence_event_id"]
            isOneToOne: false
            referencedRelation: "cs_timeline_events"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_calendly_events: {
        Row: {
          attendees: NonNullable<Json>
          cancel_reason: string | null
          client_uid: string | null
          company_id: string | null
          contact_id: string | null
          created_at: string
          crm_contact_id: string | null
          description: string | null
          end_time: string | null
          event_uri: string
          id: string
          invitee_email: string | null
          invitee_name: string | null
          location: string | null
          meeting_url: string | null
          name: string | null
          organizer_email: string | null
          privado: boolean
          provider: string
          raw: NonNullable<Json>
          settled_at: string | null
          start_time: string
          status: string | null
          synced_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attendees?: NonNullable<Json>
          cancel_reason?: string | null
          client_uid?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          crm_contact_id?: string | null
          description?: string | null
          end_time?: string | null
          event_uri: string
          id?: string
          invitee_email?: string | null
          invitee_name?: string | null
          location?: string | null
          meeting_url?: string | null
          name?: string | null
          organizer_email?: string | null
          privado?: boolean
          provider?: string
          raw?: NonNullable<Json>
          settled_at?: string | null
          start_time: string
          status?: string | null
          synced_at?: string
          user_id: string
        }
        Update: {
          attendees?: NonNullable<Json>
          cancel_reason?: string | null
          client_uid?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          crm_contact_id?: string | null
          description?: string | null
          end_time?: string | null
          event_uri?: string
          id?: string
          invitee_email?: string | null
          invitee_name?: string | null
          location?: string | null
          meeting_url?: string | null
          name?: string | null
          organizer_email?: string | null
          privado?: boolean
          provider?: string
          raw?: NonNullable<Json>
          settled_at?: string | null
          start_time?: string
          status?: string | null
          synced_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_calendly_events_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "cs_calendly_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_calendly_events_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cs_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_calendly_events_crm_contact_id_fkey"
            columns: ["crm_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_client_tags: {
        Row: {
          client_uid: string
          created_by: string | null
          data_criacao: string
          id: string
          origem_agenda_id: string | null
          tag: string
        }
        ComputedFields: never
        Insert: {
          client_uid: string
          created_by?: string | null
          data_criacao?: string
          id?: string
          origem_agenda_id?: string | null
          tag: string
        }
        Update: {
          client_uid?: string
          created_by?: string | null
          data_criacao?: string
          id?: string
          origem_agenda_id?: string | null
          tag?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_client_tags_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
        ]
      }
      cs_clients: {
        Row: {
          aporte_valor: number
          ativo: boolean
          client_uid: string
          cnpj: string | null
          comercial_responsavel_id: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          cs_responsavel_id: string | null
          current_signal: Database["public"]["Enums"]["cs_signal"]
          data_inicio_contrato: string | null
          data_renovacao: string | null
          dg_ativo: boolean
          diagnostico_causa: string | null
          exemplo: boolean
          health_score: number
          id: string
          journey_stage: Database["public"]["Enums"]["cs_journey_stage"]
          last_contact_at: string | null
          linkedin_url: string | null
          login_pda: string | null
          mesclado_em: string | null
          nome_empresa: string
          num_funcionarios: number | null
          origem: Database["public"]["Enums"]["cs_origin"]
          parent_client_uid: string | null
          pda_consumo_pct: number | null
          pessoas_mapeadas: number | null
          porte: string | null
          primeiro_sucesso_at: string | null
          produtos_ativos: string[]
          provenance: NonNullable<Json>
          rd_lifecycle: string | null
          rd_org_id: string | null
          rd_owner: string | null
          rd_synced_at: string | null
          segundo_sucesso_at: string | null
          setor: string | null
          site_url: string | null
          stage_entered_at: string
          tag_uso: string | null
          tipo_lead: Database["public"]["Enums"]["cs_client_type"]
          tipo_servico: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aporte_valor?: number
          ativo?: boolean
          client_uid: string
          cnpj?: string | null
          comercial_responsavel_id?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          cs_responsavel_id?: string | null
          current_signal?: Database["public"]["Enums"]["cs_signal"]
          data_inicio_contrato?: string | null
          data_renovacao?: string | null
          dg_ativo?: boolean
          diagnostico_causa?: string | null
          exemplo?: boolean
          health_score?: number
          id?: string
          journey_stage?: Database["public"]["Enums"]["cs_journey_stage"]
          last_contact_at?: string | null
          linkedin_url?: string | null
          login_pda?: string | null
          mesclado_em?: string | null
          nome_empresa: string
          num_funcionarios?: number | null
          origem?: Database["public"]["Enums"]["cs_origin"]
          parent_client_uid?: string | null
          pda_consumo_pct?: number | null
          pessoas_mapeadas?: number | null
          porte?: string | null
          primeiro_sucesso_at?: string | null
          produtos_ativos?: string[]
          provenance?: NonNullable<Json>
          rd_lifecycle?: string | null
          rd_org_id?: string | null
          rd_owner?: string | null
          rd_synced_at?: string | null
          segundo_sucesso_at?: string | null
          setor?: string | null
          site_url?: string | null
          stage_entered_at?: string
          tag_uso?: string | null
          tipo_lead?: Database["public"]["Enums"]["cs_client_type"]
          tipo_servico?: string | null
          updated_at?: string
        }
        Update: {
          aporte_valor?: number
          ativo?: boolean
          client_uid?: string
          cnpj?: string | null
          comercial_responsavel_id?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          cs_responsavel_id?: string | null
          current_signal?: Database["public"]["Enums"]["cs_signal"]
          data_inicio_contrato?: string | null
          data_renovacao?: string | null
          dg_ativo?: boolean
          diagnostico_causa?: string | null
          exemplo?: boolean
          health_score?: number
          id?: string
          journey_stage?: Database["public"]["Enums"]["cs_journey_stage"]
          last_contact_at?: string | null
          linkedin_url?: string | null
          login_pda?: string | null
          mesclado_em?: string | null
          nome_empresa?: string
          num_funcionarios?: number | null
          origem?: Database["public"]["Enums"]["cs_origin"]
          parent_client_uid?: string | null
          pda_consumo_pct?: number | null
          pessoas_mapeadas?: number | null
          porte?: string | null
          primeiro_sucesso_at?: string | null
          produtos_ativos?: string[]
          provenance?: NonNullable<Json>
          rd_lifecycle?: string | null
          rd_org_id?: string | null
          rd_owner?: string | null
          rd_synced_at?: string | null
          segundo_sucesso_at?: string | null
          setor?: string | null
          site_url?: string | null
          stage_entered_at?: string
          tag_uso?: string | null
          tipo_lead?: Database["public"]["Enums"]["cs_client_type"]
          tipo_servico?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_clients_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_contacts: {
        Row: {
          analista_certificado_em: string | null
          analista_pda: boolean
          ativo_no_cliente: boolean
          cargo: string | null
          client_uid: string
          contact_id: string | null
          created_at: string
          email: string | null
          id: string
          modulos_vinculados: string[]
          nome: string
          origem_detecao: Database["public"]["Enums"]["cs_contact_origin"]
          phone_key: string | null
          rd_contact_id: string | null
          tags: string[]
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          analista_certificado_em?: string | null
          analista_pda?: boolean
          ativo_no_cliente?: boolean
          cargo?: string | null
          client_uid: string
          contact_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          modulos_vinculados?: string[]
          nome: string
          origem_detecao?: Database["public"]["Enums"]["cs_contact_origin"]
          phone_key?: never
          rd_contact_id?: string | null
          tags?: string[]
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          analista_certificado_em?: string | null
          analista_pda?: boolean
          ativo_no_cliente?: boolean
          cargo?: string | null
          client_uid?: string
          contact_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          modulos_vinculados?: string[]
          nome?: string
          origem_detecao?: Database["public"]["Enums"]["cs_contact_origin"]
          phone_key?: never
          rd_contact_id?: string | null
          tags?: string[]
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cs_contacts_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "cs_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_delegations: {
        Row: {
          created_at: string
          created_by: string | null
          ends_at: string | null
          from_user_id: string
          id: string
          reason: string | null
          starts_at: string
          to_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          from_user_id: string
          id?: string
          reason?: string | null
          starts_at?: string
          to_user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          from_user_id?: string
          id?: string
          reason?: string | null
          starts_at?: string
          to_user_id?: string
        }
        Relationships: []
      }
      cs_email_acessos: {
        Row: {
          created_at: string
          owner_user_id: string
          viewer_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          owner_user_id: string
          viewer_user_id: string
        }
        Update: {
          created_at?: string
          owner_user_id?: string
          viewer_user_id?: string
        }
        Relationships: []
      }
      cs_emails: {
        Row: {
          anexos: Json | null
          arquivado_em: string | null
          body_html: string | null
          body_text: string | null
          cc_emails: string[]
          client_uid: string | null
          company_id: string | null
          contact_id: string | null
          convite: Json | null
          created_at: string
          direction: string
          enviado_pelo_compass: boolean
          from_email: string | null
          from_name: string | null
          id: string
          in_reply_to: string | null
          lido_em: string | null
          mailbox: string | null
          message_id: string | null
          owner_user_id: string | null
          raw: NonNullable<Json>
          received_at: string
          referencias: string[] | null
          snippet: string | null
          subject: string | null
          thread_key: string | null
          to_emails: string[]
        }
        ComputedFields: never
        Insert: {
          anexos?: Json | null
          arquivado_em?: string | null
          body_html?: string | null
          body_text?: string | null
          cc_emails?: string[]
          client_uid?: string | null
          company_id?: string | null
          contact_id?: string | null
          convite?: Json | null
          created_at?: string
          direction?: string
          enviado_pelo_compass?: boolean
          from_email?: string | null
          from_name?: string | null
          id?: string
          in_reply_to?: string | null
          lido_em?: string | null
          mailbox?: string | null
          message_id?: string | null
          owner_user_id?: string | null
          raw?: NonNullable<Json>
          received_at?: string
          referencias?: string[] | null
          snippet?: string | null
          subject?: string | null
          thread_key?: string | null
          to_emails?: string[]
        }
        Update: {
          anexos?: Json | null
          arquivado_em?: string | null
          body_html?: string | null
          body_text?: string | null
          cc_emails?: string[]
          client_uid?: string | null
          company_id?: string | null
          contact_id?: string | null
          convite?: Json | null
          created_at?: string
          direction?: string
          enviado_pelo_compass?: boolean
          from_email?: string | null
          from_name?: string | null
          id?: string
          in_reply_to?: string | null
          lido_em?: string | null
          mailbox?: string | null
          message_id?: string | null
          owner_user_id?: string | null
          raw?: NonNullable<Json>
          received_at?: string
          referencias?: string[] | null
          snippet?: string | null
          subject?: string | null
          thread_key?: string | null
          to_emails?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "cs_emails_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "cs_emails_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_emails_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_escalation_notices: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          acted: boolean
          client_uid: string
          days_late: number
          due_at: string
          first_seen_at: string
          kind: string
          last_seen_at: string
          note: string | null
          notified_at: string | null
          owner_id: string | null
          reason: string
          ref_id: string
          resolved_at: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          acted?: boolean
          client_uid: string
          days_late?: number
          due_at: string
          first_seen_at?: string
          kind: string
          last_seen_at?: string
          note?: string | null
          notified_at?: string | null
          owner_id?: string | null
          reason?: string
          ref_id: string
          resolved_at?: string | null
          title: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          acted?: boolean
          client_uid?: string
          days_late?: number
          due_at?: string
          first_seen_at?: string
          kind?: string
          last_seen_at?: string
          note?: string | null
          notified_at?: string | null
          owner_id?: string | null
          reason?: string
          ref_id?: string
          resolved_at?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_escalation_notices_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
        ]
      }
      cs_feature_offers: {
        Row: {
          client_uid: string
          created_at: string
          created_by: string | null
          feature_id: string
          id: string
          note: string | null
          offered_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_uid: string
          created_at?: string
          created_by?: string | null
          feature_id: string
          id?: string
          note?: string | null
          offered_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          client_uid?: string
          created_at?: string
          created_by?: string | null
          feature_id?: string
          id?: string
          note?: string | null
          offered_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_feature_offers_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
        ]
      }
      cs_journey_emails: {
        Row: {
          client_uid: string
          contact_id: string | null
          created_at: string
          due_at: string
          email_id: string
          error: string | null
          id: string
          note: string | null
          sent_at: string | null
          sent_by: string | null
          status: string
          subject: string | null
          to_email: string | null
          to_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_uid: string
          contact_id?: string | null
          created_at?: string
          due_at: string
          email_id: string
          error?: string | null
          id?: string
          note?: string | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          subject?: string | null
          to_email?: string | null
          to_name?: string | null
          updated_at?: string
        }
        Update: {
          client_uid?: string
          contact_id?: string | null
          created_at?: string
          due_at?: string
          email_id?: string
          error?: string | null
          id?: string
          note?: string | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          subject?: string | null
          to_email?: string | null
          to_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_journey_emails_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "cs_journey_emails_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cs_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_masterclass_participations: {
        Row: {
          analista_id: string | null
          client_uid: string
          contact_id: string | null
          created_at: string
          created_by: string | null
          held_at: string
          id: string
          module_id: number
          notes: string | null
          participantes: string | null
          updated_at: string
          used_at: string | null
          used_in_project: boolean
          used_note: string | null
        }
        ComputedFields: never
        Insert: {
          analista_id?: string | null
          client_uid: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          held_at?: string
          id?: string
          module_id: number
          notes?: string | null
          participantes?: string | null
          updated_at?: string
          used_at?: string | null
          used_in_project?: boolean
          used_note?: string | null
        }
        Update: {
          analista_id?: string | null
          client_uid?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          held_at?: string
          id?: string
          module_id?: number
          notes?: string | null
          participantes?: string | null
          updated_at?: string
          used_at?: string | null
          used_in_project?: boolean
          used_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cs_masterclass_participations_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "cs_masterclass_participations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cs_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_meeting_categories: {
        Row: {
          ativo: boolean
          color: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      cs_meetings: {
        Row: {
          attendees: string | null
          calendly_event_id: string | null
          category_id: string | null
          client_uid: string
          contact_id: string | null
          created_at: string
          created_by: string | null
          duration_minutes: number | null
          google_event_dono: string | null
          google_event_id: string | null
          id: string
          meeting_url: string | null
          next_step: string | null
          next_step_at: string | null
          occurred_at: string
          oferta_id: string | null
          owner_user_id: string | null
          source: string
          status: string
          summary: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attendees?: string | null
          calendly_event_id?: string | null
          category_id?: string | null
          client_uid: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          duration_minutes?: number | null
          google_event_dono?: string | null
          google_event_id?: string | null
          id?: string
          meeting_url?: string | null
          next_step?: string | null
          next_step_at?: string | null
          occurred_at?: string
          oferta_id?: string | null
          owner_user_id?: string | null
          source?: string
          status?: string
          summary?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          attendees?: string | null
          calendly_event_id?: string | null
          category_id?: string | null
          client_uid?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          duration_minutes?: number | null
          google_event_dono?: string | null
          google_event_id?: string | null
          id?: string
          meeting_url?: string | null
          next_step?: string | null
          next_step_at?: string | null
          occurred_at?: string
          oferta_id?: string | null
          owner_user_id?: string | null
          source?: string
          status?: string
          summary?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_meetings_calendly_event_id_fkey"
            columns: ["calendly_event_id"]
            isOneToOne: false
            referencedRelation: "cs_calendly_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_meetings_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "cs_meeting_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_meetings_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "cs_meetings_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cs_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_meetings_oferta_id_fkey"
            columns: ["oferta_id"]
            isOneToOne: false
            referencedRelation: "cs_reuniao_ofertas"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_oportunidades: {
        Row: {
          assumida_em: string | null
          assumida_por: string | null
          client_uid: string
          created_at: string
          deal_id: string | null
          descartada_motivo: string | null
          id: string
          motivo: string
          produto_sugerido: string | null
          sinalizada_em: string
          sinalizada_por: string | null
          status: string
          tipo: string
          updated_at: string
          valor_estimado: number | null
        }
        ComputedFields: never
        Insert: {
          assumida_em?: string | null
          assumida_por?: string | null
          client_uid: string
          created_at?: string
          deal_id?: string | null
          descartada_motivo?: string | null
          id?: string
          motivo: string
          produto_sugerido?: string | null
          sinalizada_em?: string
          sinalizada_por?: string | null
          status?: string
          tipo: string
          updated_at?: string
          valor_estimado?: number | null
        }
        Update: {
          assumida_em?: string | null
          assumida_por?: string | null
          client_uid?: string
          created_at?: string
          deal_id?: string | null
          descartada_motivo?: string | null
          id?: string
          motivo?: string
          produto_sugerido?: string | null
          sinalizada_em?: string
          sinalizada_por?: string | null
          status?: string
          tipo?: string
          updated_at?: string
          valor_estimado?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cs_oportunidades_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "cs_oportunidades_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_plataforma_uso: {
        Row: {
          atualizado_em: string
          aulas_90d: number
          client_uid: string
          email: string
          ligado_por: string
          modulos_90d: number
          nome: string | null
          ultima_atividade: string | null
          ultimo_acesso: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          aulas_90d?: number
          client_uid: string
          email: string
          ligado_por: string
          modulos_90d?: number
          nome?: string | null
          ultima_atividade?: string | null
          ultimo_acesso?: string | null
        }
        Update: {
          atualizado_em?: string
          aulas_90d?: number
          client_uid?: string
          email?: string
          ligado_por?: string
          modulos_90d?: number
          nome?: string | null
          ultima_atividade?: string | null
          ultimo_acesso?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cs_plataforma_uso_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
        ]
      }
      cs_playbook_blocks: {
        Row: {
          ativo: boolean
          cor: string
          corpo: string
          created_at: string
          created_by: string | null
          id: string
          ordem: number
          tipo: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          cor?: string
          corpo: string
          created_at?: string
          created_by?: string | null
          id?: string
          ordem?: number
          tipo: string
          titulo: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cor?: string
          corpo?: string
          created_at?: string
          created_by?: string | null
          id?: string
          ordem?: number
          tipo?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      cs_records: {
        Row: {
          author_id: string | null
          client_uid: string
          content: string
          created_at: string
          id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          client_uid: string
          content: string
          created_at?: string
          id?: string
          tipo?: string
        }
        Update: {
          author_id?: string | null
          client_uid?: string
          content?: string
          created_at?: string
          id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_records_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
        ]
      }
      cs_reuniao_ofertas: {
        Row: {
          category_id: string | null
          client_uid: string
          contact_id: string | null
          created_at: string
          duration_minutes: number | null
          escolhida_em: string | null
          escolhida_meeting_id: string | null
          escolhida_nome: string | null
          escolhida_por: string | null
          id: string
          meeting_url: string | null
          owner_user_id: string
          status: string
          summary: string | null
          title: string
          token: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          client_uid: string
          contact_id?: string | null
          created_at?: string
          duration_minutes?: number | null
          escolhida_em?: string | null
          escolhida_meeting_id?: string | null
          escolhida_nome?: string | null
          escolhida_por?: string | null
          id?: string
          meeting_url?: string | null
          owner_user_id?: string
          status?: string
          summary?: string | null
          title: string
          token?: string
        }
        Update: {
          category_id?: string | null
          client_uid?: string
          contact_id?: string | null
          created_at?: string
          duration_minutes?: number | null
          escolhida_em?: string | null
          escolhida_meeting_id?: string | null
          escolhida_nome?: string | null
          escolhida_por?: string | null
          id?: string
          meeting_url?: string | null
          owner_user_id?: string
          status?: string
          summary?: string | null
          title?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_reuniao_ofertas_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "cs_meeting_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_reuniao_ofertas_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "cs_reuniao_ofertas_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cs_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_sales: {
        Row: {
          category: string | null
          client_uid: string
          contract_ref: string | null
          created_at: string
          created_by: string | null
          currency: string
          discount: number
          external_key: string | null
          id: string
          item_kind: string
          item_name: string
          notes: string | null
          owner_user_id: string | null
          payment_method: string | null
          period_end: string | null
          period_start: string | null
          quantity: number
          recurrence: string
          sale_date: string
          source: string
          status: string
          total_value: number
          unit_value: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          client_uid: string
          contract_ref?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          discount?: number
          external_key?: string | null
          id?: string
          item_kind?: string
          item_name: string
          notes?: string | null
          owner_user_id?: string | null
          payment_method?: string | null
          period_end?: string | null
          period_start?: string | null
          quantity?: number
          recurrence?: string
          sale_date?: string
          source?: string
          status?: string
          total_value?: number
          unit_value?: number
          updated_at?: string
        }
        Update: {
          category?: string | null
          client_uid?: string
          contract_ref?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          discount?: number
          external_key?: string | null
          id?: string
          item_kind?: string
          item_name?: string
          notes?: string | null
          owner_user_id?: string | null
          payment_method?: string | null
          period_end?: string | null
          period_start?: string | null
          quantity?: number
          recurrence?: string
          sale_date?: string
          source?: string
          status?: string
          total_value?: number
          unit_value?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_sales_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
        ]
      }
      cs_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      cs_signal_snapshots: {
        Row: {
          client_uid: string
          consumo_pct: number | null
          created_at: string
          health_score: number | null
          id: string
          metadata: NonNullable<Json>
          signal: Database["public"]["Enums"]["cs_signal"]
          source: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          client_uid: string
          consumo_pct?: number | null
          created_at?: string
          health_score?: number | null
          id?: string
          metadata?: NonNullable<Json>
          signal?: Database["public"]["Enums"]["cs_signal"]
          source?: string
          week_start: string
        }
        Update: {
          client_uid?: string
          consumo_pct?: number | null
          created_at?: string
          health_score?: number | null
          id?: string
          metadata?: NonNullable<Json>
          signal?: Database["public"]["Enums"]["cs_signal"]
          source?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_signal_snapshots_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
        ]
      }
      cs_tasks: {
        Row: {
          client_uid: string
          completed_via: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          done_at: string | null
          done_by: string | null
          due_at: string
          evidence_at: string | null
          evidence_event_id: string | null
          id: string
          notes: string | null
          owner_id: string | null
          source: string
          source_ref: string | null
          status: string
          task_type: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_uid: string
          completed_via?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_at?: string
          evidence_at?: string | null
          evidence_event_id?: string | null
          id?: string
          notes?: string | null
          owner_id?: string | null
          source?: string
          source_ref?: string | null
          status?: string
          task_type?: string
          title: string
          updated_at?: string
        }
        Update: {
          client_uid?: string
          completed_via?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_at?: string
          evidence_at?: string | null
          evidence_event_id?: string | null
          id?: string
          notes?: string | null
          owner_id?: string | null
          source?: string
          source_ref?: string | null
          status?: string
          task_type?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_tasks_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "cs_tasks_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cs_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_tasks_evidence_event_id_fkey"
            columns: ["evidence_event_id"]
            isOneToOne: false
            referencedRelation: "cs_timeline_events"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_tickets: {
        Row: {
          aberto_pela_ia: boolean
          aberto_por: string | null
          canal: string
          categoria: string | null
          client_uid: string
          conversation_id: string | null
          created_at: string
          descricao: string | null
          id: string
          numero: number
          parado_avisado_em: string | null
          primeira_resposta_em: string | null
          prioridade: string
          resolucao: string | null
          resolvido_em: string | null
          responsavel_id: string | null
          status: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aberto_pela_ia?: boolean
          aberto_por?: string | null
          canal?: string
          categoria?: string | null
          client_uid: string
          conversation_id?: string | null
          created_at?: string
          descricao?: string | null
          id?: string
          numero?: number
          parado_avisado_em?: string | null
          primeira_resposta_em?: string | null
          prioridade?: string
          resolucao?: string | null
          resolvido_em?: string | null
          responsavel_id?: string | null
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          aberto_pela_ia?: boolean
          aberto_por?: string | null
          canal?: string
          categoria?: string | null
          client_uid?: string
          conversation_id?: string | null
          created_at?: string
          descricao?: string | null
          id?: string
          numero?: number
          parado_avisado_em?: string | null
          primeira_resposta_em?: string | null
          prioridade?: string
          resolucao?: string | null
          resolvido_em?: string | null
          responsavel_id?: string | null
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_tickets_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "cs_tickets_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_timeline_events: {
        Row: {
          author_id: string | null
          channel: string | null
          client_uid: string
          created_at: string
          description: string | null
          event_type: string
          id: string
          metadata: NonNullable<Json>
          occurred_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          channel?: string | null
          client_uid: string
          created_at?: string
          description?: string | null
          event_type: string
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          title: string
        }
        Update: {
          author_id?: string | null
          channel?: string | null
          client_uid?: string
          created_at?: string
          description?: string | null
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_timeline_events_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
        ]
      }
      cs_user_integrations: {
        Row: {
          calendly_connected_at: string | null
          calendly_email: string | null
          calendly_last_error: string | null
          calendly_last_sync_at: string | null
          calendly_name: string | null
          calendly_org_uri: string | null
          calendly_token: string | null
          calendly_user_uri: string | null
          created_at: string
          email_address: string | null
          email_connected_at: string | null
          gcal_connected_at: string | null
          gcal_email: string | null
          gcal_ics_url: string | null
          gcal_last_error: string | null
          gcal_last_sync_at: string | null
          meeting_url: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calendly_connected_at?: string | null
          calendly_email?: string | null
          calendly_last_error?: string | null
          calendly_last_sync_at?: string | null
          calendly_name?: string | null
          calendly_org_uri?: string | null
          calendly_token?: string | null
          calendly_user_uri?: string | null
          created_at?: string
          email_address?: string | null
          email_connected_at?: string | null
          gcal_connected_at?: string | null
          gcal_email?: string | null
          gcal_ics_url?: string | null
          gcal_last_error?: string | null
          gcal_last_sync_at?: string | null
          meeting_url?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          calendly_connected_at?: string | null
          calendly_email?: string | null
          calendly_last_error?: string | null
          calendly_last_sync_at?: string | null
          calendly_name?: string | null
          calendly_org_uri?: string | null
          calendly_token?: string | null
          calendly_user_uri?: string | null
          created_at?: string
          email_address?: string | null
          email_connected_at?: string | null
          gcal_connected_at?: string | null
          gcal_email?: string | null
          gcal_ics_url?: string | null
          gcal_last_error?: string | null
          gcal_last_sync_at?: string | null
          meeting_url?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      deal_activities: {
        Row: {
          author_id: string | null
          created_at: string
          de_stage_id: string | null
          deal_id: string
          descricao: string | null
          id: string
          occurred_at: string
          para_stage_id: string | null
          rd_activity_id: string | null
          rd_autor: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          created_at?: string
          de_stage_id?: string | null
          deal_id: string
          descricao?: string | null
          id?: string
          occurred_at?: string
          para_stage_id?: string | null
          rd_activity_id?: string | null
          rd_autor?: string | null
          tipo: string
        }
        Update: {
          author_id?: string | null
          created_at?: string
          de_stage_id?: string | null
          deal_id?: string
          descricao?: string | null
          id?: string
          occurred_at?: string
          para_stage_id?: string | null
          rd_activity_id?: string | null
          rd_autor?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_activities_de_stage_id_fkey"
            columns: ["de_stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_activities_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_activities_para_stage_id_fkey"
            columns: ["para_stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_anexos: {
        Row: {
          caminho: string
          created_at: string
          criado_por: string | null
          deal_id: string
          id: string
          mime: string | null
          nome: string
          observacao: string | null
          tamanho: number | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          caminho: string
          created_at?: string
          criado_por?: string | null
          deal_id: string
          id?: string
          mime?: string | null
          nome: string
          observacao?: string | null
          tamanho?: number | null
          tipo?: string
        }
        Update: {
          caminho?: string
          created_at?: string
          criado_por?: string | null
          deal_id?: string
          id?: string
          mime?: string | null
          nome?: string
          observacao?: string | null
          tamanho?: number | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_anexos_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_contacts: {
        Row: {
          contact_id: string
          deal_id: string
          papel: string | null
          principal: boolean
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          deal_id: string
          papel?: string | null
          principal?: boolean
        }
        Update: {
          contact_id?: string
          deal_id?: string
          papel?: string | null
          principal?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "deal_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_contacts_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_faturamento_cnpjs: {
        Row: {
          ca_nf_numeros: string | null
          ca_nf_status: string | null
          ca_sincronizado_em: string | null
          ca_situacao: string | null
          ca_valor_faturado: number | null
          ca_venda_id: string | null
          ca_venda_numero: number | null
          cnpj: string
          company_id: string | null
          created_at: string
          created_by: string | null
          deal_id: string
          id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          ca_nf_numeros?: string | null
          ca_nf_status?: string | null
          ca_sincronizado_em?: string | null
          ca_situacao?: string | null
          ca_valor_faturado?: number | null
          ca_venda_id?: string | null
          ca_venda_numero?: number | null
          cnpj: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id: string
          id?: string
          valor: number
        }
        Update: {
          ca_nf_numeros?: string | null
          ca_nf_status?: string | null
          ca_sincronizado_em?: string | null
          ca_situacao?: string | null
          ca_valor_faturado?: number | null
          ca_venda_id?: string | null
          ca_venda_numero?: number | null
          cnpj?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string
          id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "deal_faturamento_cnpjs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_faturamento_cnpjs_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_products: {
        Row: {
          deal_id: string
          desconto: number
          desconto_tipo: string
          id: string
          nome: string
          ordem: number
          product_id: string | null
          quantidade: number
          recorrencia: string
          total: number
          valor_unitario: number
        }
        ComputedFields: never
        Insert: {
          deal_id: string
          desconto?: number
          desconto_tipo?: string
          id?: string
          nome: string
          ordem?: number
          product_id?: string | null
          quantidade?: number
          recorrencia?: string
          total?: number
          valor_unitario?: number
        }
        Update: {
          deal_id?: string
          desconto?: number
          desconto_tipo?: string
          id?: string
          nome?: string
          ordem?: number
          product_id?: string | null
          quantidade?: number
          recorrencia?: string
          total?: number
          valor_unitario?: number
        }
        Relationships: [
          {
            foreignKeyName: "deal_products_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      deals: {
        Row: {
          absorvido_por: string | null
          adm_checked_at: string | null
          adm_checked_by: string | null
          adm_pendencia: string | null
          adm_pendencia_em: string | null
          agendado_em: string | null
          amount: number
          arquivado_em: string | null
          ca_nf_numeros: string | null
          ca_nf_status: string | null
          ca_sincronizado_em: string | null
          ca_situacao: string | null
          ca_valor_faturado: number | null
          ca_venda_id: string | null
          ca_venda_numero: number | null
          campanha: string | null
          categoria_venda: string | null
          closed_at: string | null
          closed_at_original: string | null
          cnpj_faturamento: string | null
          company_id: string
          congelado_ate: string | null
          congelado_em: string | null
          congelado_motivo: string | null
          congelado_por: string | null
          contact_id: string | null
          contato_faturamento_id: string | null
          contrato_assinado_em: string | null
          cortesia: boolean
          created_at: string
          created_at_original: string | null
          created_by: string | null
          cs_entregue_em: string | null
          currency: string
          devolutiva_em: string | null
          devolutiva_user_id: string | null
          emails_faturamento: string[]
          emissao_prevista_em: string | null
          esteira: string
          executivo_user_id: string | null
          exemplo: boolean
          faturado_em: string | null
          fonte: string | null
          fonte_original: string | null
          forma_pagamento: string | null
          hubspot_id: string | null
          id: string
          impostos_calculo: Json | null
          lost_note: string | null
          lost_reason: string | null
          motivo_venda: string | null
          nome: string
          observacao_adm: string | null
          oc_anexo_url: string | null
          oc_situacao: string | null
          ordem_compra_em: string | null
          ordem_compra_numero: string | null
          owner_original: string | null
          owner_user_id: string | null
          parcelas: number | null
          pipeline_id: string | null
          prazo_pagamento: string | null
          previsao_fechamento: string | null
          produtos_texto: string | null
          proposta_aceita_em: string | null
          provenance: NonNullable<Json>
          proximo_passo: string | null
          proximo_passo_em: string | null
          rd_deal_id: string | null
          rd_historico_em: string | null
          rd_pipeline: string | null
          rd_stage: string | null
          reuniao_em: string | null
          sdr_user_id: string | null
          stage_id: string | null
          status: string
          status_reuniao: string | null
          temperatura: string | null
          tipo_venda: string | null
          trilha: string | null
          updated_at: string
          valor_impostos: number | null
          valor_liquido: number | null
          vezes_congelado: number
          deal_data_ganho: string | null
        }
        ComputedFields: "deal_data_ganho"
        Insert: {
          absorvido_por?: string | null
          adm_checked_at?: string | null
          adm_checked_by?: string | null
          adm_pendencia?: string | null
          adm_pendencia_em?: string | null
          agendado_em?: string | null
          amount?: number
          arquivado_em?: string | null
          ca_nf_numeros?: string | null
          ca_nf_status?: string | null
          ca_sincronizado_em?: string | null
          ca_situacao?: string | null
          ca_valor_faturado?: number | null
          ca_venda_id?: string | null
          ca_venda_numero?: number | null
          campanha?: string | null
          categoria_venda?: string | null
          closed_at?: string | null
          closed_at_original?: string | null
          cnpj_faturamento?: string | null
          company_id: string
          congelado_ate?: string | null
          congelado_em?: string | null
          congelado_motivo?: string | null
          congelado_por?: string | null
          contact_id?: string | null
          contato_faturamento_id?: string | null
          contrato_assinado_em?: string | null
          cortesia?: boolean
          created_at?: string
          created_at_original?: string | null
          created_by?: string | null
          cs_entregue_em?: string | null
          currency?: string
          devolutiva_em?: string | null
          devolutiva_user_id?: string | null
          emails_faturamento?: string[]
          emissao_prevista_em?: string | null
          esteira?: string
          executivo_user_id?: string | null
          exemplo?: boolean
          faturado_em?: string | null
          fonte?: string | null
          fonte_original?: string | null
          forma_pagamento?: string | null
          hubspot_id?: string | null
          id?: string
          impostos_calculo?: Json | null
          lost_note?: string | null
          lost_reason?: string | null
          motivo_venda?: string | null
          nome: string
          observacao_adm?: string | null
          oc_anexo_url?: string | null
          oc_situacao?: string | null
          ordem_compra_em?: string | null
          ordem_compra_numero?: string | null
          owner_original?: string | null
          owner_user_id?: string | null
          parcelas?: number | null
          pipeline_id?: string | null
          prazo_pagamento?: string | null
          previsao_fechamento?: string | null
          produtos_texto?: string | null
          proposta_aceita_em?: string | null
          provenance?: NonNullable<Json>
          proximo_passo?: string | null
          proximo_passo_em?: string | null
          rd_deal_id?: string | null
          rd_historico_em?: string | null
          rd_pipeline?: string | null
          rd_stage?: string | null
          reuniao_em?: string | null
          sdr_user_id?: string | null
          stage_id?: string | null
          status?: string
          status_reuniao?: string | null
          temperatura?: string | null
          tipo_venda?: string | null
          trilha?: string | null
          updated_at?: string
          valor_impostos?: number | null
          valor_liquido?: number | null
          vezes_congelado?: number
        }
        Update: {
          absorvido_por?: string | null
          adm_checked_at?: string | null
          adm_checked_by?: string | null
          adm_pendencia?: string | null
          adm_pendencia_em?: string | null
          agendado_em?: string | null
          amount?: number
          arquivado_em?: string | null
          ca_nf_numeros?: string | null
          ca_nf_status?: string | null
          ca_sincronizado_em?: string | null
          ca_situacao?: string | null
          ca_valor_faturado?: number | null
          ca_venda_id?: string | null
          ca_venda_numero?: number | null
          campanha?: string | null
          categoria_venda?: string | null
          closed_at?: string | null
          closed_at_original?: string | null
          cnpj_faturamento?: string | null
          company_id?: string
          congelado_ate?: string | null
          congelado_em?: string | null
          congelado_motivo?: string | null
          congelado_por?: string | null
          contact_id?: string | null
          contato_faturamento_id?: string | null
          contrato_assinado_em?: string | null
          cortesia?: boolean
          created_at?: string
          created_at_original?: string | null
          created_by?: string | null
          cs_entregue_em?: string | null
          currency?: string
          devolutiva_em?: string | null
          devolutiva_user_id?: string | null
          emails_faturamento?: string[]
          emissao_prevista_em?: string | null
          esteira?: string
          executivo_user_id?: string | null
          exemplo?: boolean
          faturado_em?: string | null
          fonte?: string | null
          fonte_original?: string | null
          forma_pagamento?: string | null
          hubspot_id?: string | null
          id?: string
          impostos_calculo?: Json | null
          lost_note?: string | null
          lost_reason?: string | null
          motivo_venda?: string | null
          nome?: string
          observacao_adm?: string | null
          oc_anexo_url?: string | null
          oc_situacao?: string | null
          ordem_compra_em?: string | null
          ordem_compra_numero?: string | null
          owner_original?: string | null
          owner_user_id?: string | null
          parcelas?: number | null
          pipeline_id?: string | null
          prazo_pagamento?: string | null
          previsao_fechamento?: string | null
          produtos_texto?: string | null
          proposta_aceita_em?: string | null
          provenance?: NonNullable<Json>
          proximo_passo?: string | null
          proximo_passo_em?: string | null
          rd_deal_id?: string | null
          rd_historico_em?: string | null
          rd_pipeline?: string | null
          rd_stage?: string | null
          reuniao_em?: string | null
          sdr_user_id?: string | null
          stage_id?: string | null
          status?: string
          status_reuniao?: string | null
          temperatura?: string | null
          tipo_venda?: string | null
          trilha?: string | null
          updated_at?: string
          valor_impostos?: number | null
          valor_liquido?: number | null
          vezes_congelado?: number
        }
        Relationships: [
          {
            foreignKeyName: "deals_absorvido_por_fkey"
            columns: ["absorvido_por"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_contato_faturamento_id_fkey"
            columns: ["contato_faturamento_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      dedupe_candidates: {
        Row: {
          created_at: string
          id: string
          kind: string
          left_id: string
          motivo: string
          resolved_at: string | null
          resolved_by: string | null
          right_id: string
          score: number
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          left_id: string
          motivo: string
          resolved_at?: string | null
          resolved_by?: string | null
          right_id: string
          score?: number
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          left_id?: string
          motivo?: string
          resolved_at?: string | null
          resolved_by?: string | null
          right_id?: string
          score?: number
          status?: string
        }
        Relationships: []
      }
      email_assinaturas: {
        Row: {
          ativo: boolean
          cargo: string
          created_at: string
          email: string
          foto_url: string | null
          nome_exibicao: string
          telefone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          cargo: string
          created_at?: string
          email: string
          foto_url?: string | null
          nome_exibicao: string
          telefone?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cargo?: string
          created_at?: string
          email?: string
          foto_url?: string | null
          nome_exibicao?: string
          telefone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      email_campanhas: {
        Row: {
          agendada_para: string | null
          assunto: string
          concluida_em: string | null
          corpo: string
          created_at: string
          criado_por: string | null
          destinatarios: number
          formato: string
          id: string
          imagem_topo: string | null
          iniciada_em: string | null
          nome: string
          origem_campanha_id: string | null
          plano_id: string | null
          preheader: string | null
          reengajar: string | null
          reengajar_ate: string | null
          remetente_email: string
          remetente_nome: string
          responder_para: string | null
          responder_para_modo: string
          responder_para_usuario_id: string | null
          segmento_id: string | null
          sem_assinatura: boolean
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agendada_para?: string | null
          assunto?: string
          concluida_em?: string | null
          corpo?: string
          created_at?: string
          criado_por?: string | null
          destinatarios?: number
          formato?: string
          id?: string
          imagem_topo?: string | null
          iniciada_em?: string | null
          nome: string
          origem_campanha_id?: string | null
          plano_id?: string | null
          preheader?: string | null
          reengajar?: string | null
          reengajar_ate?: string | null
          remetente_email?: string
          remetente_nome?: string
          responder_para?: string | null
          responder_para_modo?: string
          responder_para_usuario_id?: string | null
          segmento_id?: string | null
          sem_assinatura?: boolean
          status?: string
          updated_at?: string
        }
        Update: {
          agendada_para?: string | null
          assunto?: string
          concluida_em?: string | null
          corpo?: string
          created_at?: string
          criado_por?: string | null
          destinatarios?: number
          formato?: string
          id?: string
          imagem_topo?: string | null
          iniciada_em?: string | null
          nome?: string
          origem_campanha_id?: string | null
          plano_id?: string | null
          preheader?: string | null
          reengajar?: string | null
          reengajar_ate?: string | null
          remetente_email?: string
          remetente_nome?: string
          responder_para?: string | null
          responder_para_modo?: string
          responder_para_usuario_id?: string | null
          segmento_id?: string | null
          sem_assinatura?: boolean
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_campanhas_origem_campanha_id_fkey"
            columns: ["origem_campanha_id"]
            isOneToOne: false
            referencedRelation: "email_campanhas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_campanhas_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "mkt_planos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_campanhas_responder_para_usuario_id_fkey"
            columns: ["responder_para_usuario_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_campanhas_segmento_id_fkey"
            columns: ["segmento_id"]
            isOneToOne: false
            referencedRelation: "email_segmentos"
            referencedColumns: ["id"]
          },
        ]
      }
      email_cliques: {
        Row: {
          campanha_id: string | null
          created_at: string
          envio_id: string
          id: string
          url: string
        }
        ComputedFields: never
        Insert: {
          campanha_id?: string | null
          created_at?: string
          envio_id: string
          id?: string
          url: string
        }
        Update: {
          campanha_id?: string | null
          created_at?: string
          envio_id?: string
          id?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_cliques_envio_id_fkey"
            columns: ["envio_id"]
            isOneToOne: false
            referencedRelation: "email_envios"
            referencedColumns: ["id"]
          },
        ]
      }
      email_descadastros: {
        Row: {
          campanha_id: string | null
          created_at: string
          email: string
          motivo: string | null
          origem: string
        }
        ComputedFields: never
        Insert: {
          campanha_id?: string | null
          created_at?: string
          email: string
          motivo?: string | null
          origem?: string
        }
        Update: {
          campanha_id?: string | null
          created_at?: string
          email?: string
          motivo?: string | null
          origem?: string
        }
        Relationships: []
      }
      email_envios: {
        Row: {
          aberto_em: string | null
          aberturas: number
          assunto: string | null
          automacao_id: string | null
          campanha_id: string | null
          clicado_em: string | null
          cliques: number
          created_at: string
          descadastrou_em: string | null
          email: string
          empresa: string | null
          entidade: string | null
          enviado_em: string | null
          erro: string | null
          execucao_id: string | null
          id: string
          lead_id: string | null
          nome: string | null
          passo_id: string | null
          registro_id: string | null
          resend_id: string | null
          responder_para_usado: string | null
          status: string
          token: string
          ultima_abertura_em: string | null
        }
        ComputedFields: never
        Insert: {
          aberto_em?: string | null
          aberturas?: number
          assunto?: string | null
          automacao_id?: string | null
          campanha_id?: string | null
          clicado_em?: string | null
          cliques?: number
          created_at?: string
          descadastrou_em?: string | null
          email: string
          empresa?: string | null
          entidade?: string | null
          enviado_em?: string | null
          erro?: string | null
          execucao_id?: string | null
          id?: string
          lead_id?: string | null
          nome?: string | null
          passo_id?: string | null
          registro_id?: string | null
          resend_id?: string | null
          responder_para_usado?: string | null
          status?: string
          token?: string
          ultima_abertura_em?: string | null
        }
        Update: {
          aberto_em?: string | null
          aberturas?: number
          assunto?: string | null
          automacao_id?: string | null
          campanha_id?: string | null
          clicado_em?: string | null
          cliques?: number
          created_at?: string
          descadastrou_em?: string | null
          email?: string
          empresa?: string | null
          entidade?: string | null
          enviado_em?: string | null
          erro?: string | null
          execucao_id?: string | null
          id?: string
          lead_id?: string | null
          nome?: string | null
          passo_id?: string | null
          registro_id?: string | null
          resend_id?: string | null
          responder_para_usado?: string | null
          status?: string
          token?: string
          ultima_abertura_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_envios_automacao_id_fkey"
            columns: ["automacao_id"]
            isOneToOne: false
            referencedRelation: "automacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_envios_campanha_id_fkey"
            columns: ["campanha_id"]
            isOneToOne: false
            referencedRelation: "email_campanhas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_envios_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      email_modelos: {
        Row: {
          assunto: string | null
          corpo: string
          created_at: string
          criado_por: string | null
          formato: string
          id: string
          nome: string
          preheader: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assunto?: string | null
          corpo?: string
          created_at?: string
          criado_por?: string | null
          formato?: string
          id?: string
          nome: string
          preheader?: string | null
          updated_at?: string
        }
        Update: {
          assunto?: string | null
          corpo?: string
          created_at?: string
          criado_por?: string | null
          formato?: string
          id?: string
          nome?: string
          preheader?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      email_segmento_membros: {
        Row: {
          criado_em: string
          email: string
          empresa: string | null
          nome: string | null
          segmento_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          email: string
          empresa?: string | null
          nome?: string | null
          segmento_id: string
        }
        Update: {
          criado_em?: string
          email?: string
          empresa?: string | null
          nome?: string | null
          segmento_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_segmento_membros_segmento_id_fkey"
            columns: ["segmento_id"]
            isOneToOne: false
            referencedRelation: "email_segmentos"
            referencedColumns: ["id"]
          },
        ]
      }
      email_segmentos: {
        Row: {
          contado_em: string | null
          created_at: string
          criado_por: string | null
          descricao: string | null
          id: string
          nome: string
          plano_id: string | null
          regras: NonNullable<Json>
          ultima_contagem: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contado_em?: string | null
          created_at?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          nome: string
          plano_id?: string | null
          regras?: NonNullable<Json>
          ultima_contagem?: number | null
          updated_at?: string
        }
        Update: {
          contado_em?: string | null
          created_at?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          nome?: string
          plano_id?: string | null
          regras?: NonNullable<Json>
          ultima_contagem?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_segmentos_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "mkt_planos"
            referencedColumns: ["id"]
          },
        ]
      }
      empresas_grupos_ignorados: {
        Row: {
          decisao: string
          filhas: string[]
          grupo: string
          ignorado_em: string
          ignorado_por: string | null
          mae_id: string | null
          observacao: string | null
        }
        ComputedFields: never
        Insert: {
          decisao?: string
          filhas?: string[]
          grupo: string
          ignorado_em?: string
          ignorado_por?: string | null
          mae_id?: string | null
          observacao?: string | null
        }
        Update: {
          decisao?: string
          filhas?: string[]
          grupo?: string
          ignorado_em?: string
          ignorado_por?: string | null
          mae_id?: string | null
          observacao?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "empresas_grupos_ignorados_mae_id_fkey"
            columns: ["mae_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      empresas_mescladas: {
        Row: {
          fica_id: string
          id: string
          mesclado_em: string
          mesclado_por: string | null
          movidos: NonNullable<Json>
          sai_dados: NonNullable<Json>
          sai_id: string
          sai_nome: string | null
          sai_rd_org_id: string | null
        }
        ComputedFields: never
        Insert: {
          fica_id: string
          id?: string
          mesclado_em?: string
          mesclado_por?: string | null
          movidos?: NonNullable<Json>
          sai_dados: NonNullable<Json>
          sai_id: string
          sai_nome?: string | null
          sai_rd_org_id?: string | null
        }
        Update: {
          fica_id?: string
          id?: string
          mesclado_em?: string
          mesclado_por?: string | null
          movidos?: NonNullable<Json>
          sai_dados?: NonNullable<Json>
          sai_id?: string
          sai_nome?: string | null
          sai_rd_org_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "empresas_mescladas_fica_id_fkey"
            columns: ["fica_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      empresas_solicitacoes: {
        Row: {
          alvo_ids: string[]
          alvo_nomes: string[]
          decidido_em: string | null
          decidido_por: string | null
          fica_id: string | null
          fica_nome: string | null
          grupo: string | null
          id: string
          motivo: string
          nova_mae_nome: string | null
          observacao: string | null
          resultado: Json | null
          solicitado_em: string
          solicitado_por: string
          status: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          alvo_ids: string[]
          alvo_nomes?: string[]
          decidido_em?: string | null
          decidido_por?: string | null
          fica_id?: string | null
          fica_nome?: string | null
          grupo?: string | null
          id?: string
          motivo: string
          nova_mae_nome?: string | null
          observacao?: string | null
          resultado?: Json | null
          solicitado_em?: string
          solicitado_por?: string
          status?: string
          tipo: string
        }
        Update: {
          alvo_ids?: string[]
          alvo_nomes?: string[]
          decidido_em?: string | null
          decidido_por?: string | null
          fica_id?: string | null
          fica_nome?: string | null
          grupo?: string | null
          id?: string
          motivo?: string
          nova_mae_nome?: string | null
          observacao?: string | null
          resultado?: Json | null
          solicitado_em?: string
          solicitado_por?: string
          status?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "empresas_solicitacoes_fica_id_fkey"
            columns: ["fica_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      fatura_parcelas: {
        Row: {
          created_at: string
          fatura_id: string
          id: string
          numero: number
          pago_em: string | null
          updated_at: string
          valor: number
          vencimento: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fatura_id: string
          id?: string
          numero: number
          pago_em?: string | null
          updated_at?: string
          valor: number
          vencimento: string
        }
        Update: {
          created_at?: string
          fatura_id?: string
          id?: string
          numero?: number
          pago_em?: string | null
          updated_at?: string
          valor?: number
          vencimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "fatura_parcelas_fatura_id_fkey"
            columns: ["fatura_id"]
            isOneToOne: false
            referencedRelation: "faturas"
            referencedColumns: ["id"]
          },
        ]
      }
      faturas: {
        Row: {
          cancelada_em: string | null
          cancelada_motivo: string | null
          cnpj: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          deal_id: string
          emitida_em: string
          id: string
          numero_nf: string
          observacao: string | null
          retencoes: number
          status: string
          updated_at: string
          valor_bruto: number
          valor_liquido: number
        }
        ComputedFields: never
        Insert: {
          cancelada_em?: string | null
          cancelada_motivo?: string | null
          cnpj?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id: string
          emitida_em: string
          id?: string
          numero_nf: string
          observacao?: string | null
          retencoes?: number
          status?: string
          updated_at?: string
          valor_bruto: number
          valor_liquido: number
        }
        Update: {
          cancelada_em?: string | null
          cancelada_motivo?: string | null
          cnpj?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string
          emitida_em?: string
          id?: string
          numero_nf?: string
          observacao?: string | null
          retencoes?: number
          status?: string
          updated_at?: string
          valor_bruto?: number
          valor_liquido?: number
        }
        Relationships: [
          {
            foreignKeyName: "faturas_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faturas_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      fichas_cadastrais: {
        Row: {
          cidade: string | null
          company_id: string | null
          confirmada_em: string | null
          confirmada_por: string | null
          contact_id: string | null
          created_at: string
          dados: NonNullable<Json>
          documento: string | null
          email: string | null
          enviada_em: string
          estado: string | null
          externo_id: string | null
          id: string
          nome: string
          nome_fantasia: string | null
          origem: string
          tipo: string
          updated_at: string
          vendedor_nome: string | null
          vendedor_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cidade?: string | null
          company_id?: string | null
          confirmada_em?: string | null
          confirmada_por?: string | null
          contact_id?: string | null
          created_at?: string
          dados?: NonNullable<Json>
          documento?: string | null
          email?: string | null
          enviada_em: string
          estado?: string | null
          externo_id?: string | null
          id?: string
          nome: string
          nome_fantasia?: string | null
          origem: string
          tipo: string
          updated_at?: string
          vendedor_nome?: string | null
          vendedor_user_id?: string | null
        }
        Update: {
          cidade?: string | null
          company_id?: string | null
          confirmada_em?: string | null
          confirmada_por?: string | null
          contact_id?: string | null
          created_at?: string
          dados?: NonNullable<Json>
          documento?: string | null
          email?: string | null
          enviada_em?: string
          estado?: string | null
          externo_id?: string | null
          id?: string
          nome?: string
          nome_fantasia?: string | null
          origem?: string
          tipo?: string
          updated_at?: string
          vendedor_nome?: string | null
          vendedor_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fichas_cadastrais_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_cadastrais_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      google_agenda_contas: {
        Row: {
          access_token: string | null
          conectado_em: string
          email: string | null
          escopo: string | null
          expira_em: string | null
          refresh_token: string
          ultimo_erro: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          conectado_em?: string
          email?: string | null
          escopo?: string | null
          expira_em?: string | null
          refresh_token: string
          ultimo_erro?: string | null
          user_id: string
        }
        Update: {
          access_token?: string | null
          conectado_em?: string
          email?: string | null
          escopo?: string | null
          expira_em?: string | null
          refresh_token?: string
          ultimo_erro?: string | null
          user_id?: string
        }
        Relationships: []
      }
      google_agenda_estados: {
        Row: {
          criado_em: string
          estado: string
          user_id: string
          voltar_para: string | null
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          estado: string
          user_id: string
          voltar_para?: string | null
        }
        Update: {
          criado_em?: string
          estado?: string
          user_id?: string
          voltar_para?: string | null
        }
        Relationships: []
      }
      google_agenda_sync_logs: {
        Row: {
          duracao_ms: number | null
          email: string | null
          erro: string | null
          eventos: number
          fonte: string
          id: string
          iniciado_em: string
          origem: string
          privados: number
          removidos: number
          status: string
          substituidos: number
          user_id: string
          vinculados: number
        }
        ComputedFields: never
        Insert: {
          duracao_ms?: number | null
          email?: string | null
          erro?: string | null
          eventos?: number
          fonte: string
          id?: string
          iniciado_em?: string
          origem?: string
          privados?: number
          removidos?: number
          status: string
          substituidos?: number
          user_id: string
          vinculados?: number
        }
        Update: {
          duracao_ms?: number | null
          email?: string | null
          erro?: string | null
          eventos?: number
          fonte?: string
          id?: string
          iniciado_em?: string
          origem?: string
          privados?: number
          removidos?: number
          status?: string
          substituidos?: number
          user_id?: string
          vinculados?: number
        }
        Relationships: []
      }
      historico_responsaveis: {
        Row: {
          changed_at: string
          changed_by: string | null
          entidade: string
          entity_id: string
          field: string
          from_user: string | null
          id: string
          motivo: string | null
          to_user: string | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          entidade: string
          entity_id: string
          field: string
          from_user?: string | null
          id?: string
          motivo?: string | null
          to_user?: string | null
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          entidade?: string
          entity_id?: string
          field?: string
          from_user?: string | null
          id?: string
          motivo?: string | null
          to_user?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "historico_responsaveis_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_responsaveis_from_user_fkey"
            columns: ["from_user"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_responsaveis_to_user_fkey"
            columns: ["to_user"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      icp_config: {
        Row: {
          id: string
          is_active: boolean
          name: string
          rules: NonNullable<Json>
          thresholds: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_active?: boolean
          name?: string
          rules?: NonNullable<Json>
          thresholds?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          id?: string
          is_active?: boolean
          name?: string
          rules?: NonNullable<Json>
          thresholds?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      impostos_regras: {
        Row: {
          ativo: boolean
          atualizado_em: string
          atualizado_por: string | null
          categoria_especial_iss: boolean
          chave: string | null
          classificacao: string | null
          criado_em: string
          exceto_regimes: string[]
          id: string
          itens: NonNullable<Json>
          municipio: string | null
          nome: string
          observacoes: string | null
          ordem: number
          prioridade: number
          product_id: string | null
          regime: string | null
          tipo_pessoa: string | null
          valor_max: number | null
          valor_min: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          categoria_especial_iss?: boolean
          chave?: string | null
          classificacao?: string | null
          criado_em?: string
          exceto_regimes?: string[]
          id?: string
          itens?: NonNullable<Json>
          municipio?: string | null
          nome: string
          observacoes?: string | null
          ordem?: number
          prioridade?: number
          product_id?: string | null
          regime?: string | null
          tipo_pessoa?: string | null
          valor_max?: number | null
          valor_min?: number | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          categoria_especial_iss?: boolean
          chave?: string | null
          classificacao?: string | null
          criado_em?: string
          exceto_regimes?: string[]
          id?: string
          itens?: NonNullable<Json>
          municipio?: string | null
          nome?: string
          observacoes?: string | null
          ordem?: number
          prioridade?: number
          product_id?: string | null
          regime?: string | null
          tipo_pessoa?: string | null
          valor_max?: number | null
          valor_min?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "impostos_regras_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      impostos_simulacoes: {
        Row: {
          company_id: string | null
          criado_em: string
          entrada: NonNullable<Json>
          id: string
          resultado: NonNullable<Json>
          titulo: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          criado_em?: string
          entrada: NonNullable<Json>
          id?: string
          resultado: NonNullable<Json>
          titulo?: string | null
          user_id?: string
        }
        Update: {
          company_id?: string | null
          criado_em?: string
          entrada?: NonNullable<Json>
          id?: string
          resultado?: NonNullable<Json>
          titulo?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "impostos_simulacoes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      integracao_tokens: {
        Row: {
          criado_em: string
          criado_por: string | null
          hash: string
          id: string
          nome: string
          prefixo: string
          revogado_em: string | null
          usado_em: string | null
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          criado_por?: string | null
          hash: string
          id?: string
          nome?: string
          prefixo: string
          revogado_em?: string | null
          usado_em?: string | null
        }
        Update: {
          criado_em?: string
          criado_por?: string | null
          hash?: string
          id?: string
          nome?: string
          prefixo?: string
          revogado_em?: string | null
          usado_em?: string | null
        }
        Relationships: []
      }
      integration_logs: {
        Row: {
          action: string
          created_at: string
          detail: Json | null
          id: string
          provider: string
          status: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          detail?: Json | null
          id?: string
          provider: string
          status: string
        }
        Update: {
          action?: string
          created_at?: string
          detail?: Json | null
          id?: string
          provider?: string
          status?: string
        }
        Relationships: []
      }
      kanban_etapas_ocultas: {
        Row: {
          etapas: string[]
          id: string
          quadro: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          etapas?: string[]
          id?: string
          quadro: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          etapas?: string[]
          id?: string
          quadro?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      lead_conversoes: {
        Row: {
          canal: string | null
          created_at: string
          id: string
          lead_id: string
          nome: string
          ocorrida_em: string | null
          origem: string | null
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          canal?: string | null
          created_at?: string
          id?: string
          lead_id: string
          nome: string
          ocorrida_em?: string | null
          origem?: string | null
          payload?: NonNullable<Json>
        }
        Update: {
          canal?: string | null
          created_at?: string
          id?: string
          lead_id?: string
          nome?: string
          ocorrida_em?: string | null
          origem?: string | null
          payload?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "lead_conversoes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_interactions: {
        Row: {
          author_id: string | null
          content: string | null
          created_at: string
          external_id: string | null
          id: string
          lead_id: string
          metadata: Json | null
          type: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          content?: string | null
          created_at?: string
          external_id?: string | null
          id?: string
          lead_id: string
          metadata?: Json | null
          type: string
        }
        Update: {
          author_id?: string | null
          content?: string | null
          created_at?: string
          external_id?: string | null
          id?: string
          lead_id?: string
          metadata?: Json | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_interactions_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_meeting_invites: {
        Row: {
          briefing_message_id: string | null
          briefing_sent_at: string | null
          created_at: string
          duration_min: number
          error: string | null
          executivo_id: string | null
          handoff: string | null
          id: string
          invite_message_id: string | null
          lead_id: string
          meeting_at: string
          method: string
          sdr_id: string | null
          sequence: number
          to_emails: string[]
          uid: string
        }
        ComputedFields: never
        Insert: {
          briefing_message_id?: string | null
          briefing_sent_at?: string | null
          created_at?: string
          duration_min?: number
          error?: string | null
          executivo_id?: string | null
          handoff?: string | null
          id?: string
          invite_message_id?: string | null
          lead_id: string
          meeting_at: string
          method?: string
          sdr_id?: string | null
          sequence?: number
          to_emails?: string[]
          uid: string
        }
        Update: {
          briefing_message_id?: string | null
          briefing_sent_at?: string | null
          created_at?: string
          duration_min?: number
          error?: string | null
          executivo_id?: string | null
          handoff?: string | null
          id?: string
          invite_message_id?: string | null
          lead_id?: string
          meeting_at?: string
          method?: string
          sdr_id?: string | null
          sequence?: number
          to_emails?: string[]
          uid?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_meeting_invites_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_notes: {
        Row: {
          author_id: string | null
          content: string
          created_at: string
          id: string
          lead_id: string
          rd_activity_id: string | null
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          content: string
          created_at?: string
          id?: string
          lead_id: string
          rd_activity_id?: string | null
        }
        Update: {
          author_id?: string | null
          content?: string
          created_at?: string
          id?: string
          lead_id?: string
          rd_activity_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_notes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_touches: {
        Row: {
          action_type: string
          author_id: string | null
          channel: string
          created_at: string
          follow_up_done_at: string | null
          follow_up_done_by: string | null
          id: string
          lead_id: string
          metadata: NonNullable<Json>
          next_follow_up_at: string | null
          notes: string | null
          occurred_at: string
          outcome: string
          touch_number: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          author_id?: string | null
          channel: string
          created_at?: string
          follow_up_done_at?: string | null
          follow_up_done_by?: string | null
          id?: string
          lead_id: string
          metadata?: NonNullable<Json>
          next_follow_up_at?: string | null
          notes?: string | null
          occurred_at?: string
          outcome: string
          touch_number?: number
          updated_at?: string
        }
        Update: {
          action_type?: string
          author_id?: string | null
          channel?: string
          created_at?: string
          follow_up_done_at?: string | null
          follow_up_done_by?: string | null
          id?: string
          lead_id?: string
          metadata?: NonNullable<Json>
          next_follow_up_at?: string | null
          notes?: string | null
          occurred_at?: string
          outcome?: string
          touch_number?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_touches_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          ad_name: string | null
          approach_result: string | null
          assigned_to: string | null
          bant: NonNullable<Json>
          cadence_started_at: string | null
          cadence_status: string
          cadence_track: string | null
          campaign: string | null
          channel: string | null
          company_description: string | null
          company_id: string | null
          company_linkedin: string | null
          company_location: string | null
          company_name: string | null
          company_segment: string | null
          company_size: string | null
          company_summary: string | null
          company_website: string | null
          contact_id: string | null
          converted_at: string | null
          created_at: string
          deal_id: string | null
          demo_free: boolean | null
          email: string | null
          enriched_at: string | null
          enrichment_status: Database["public"]["Enums"]["enrichment_status"]
          executivo_id: string | null
          exemplo: boolean
          first_approach_at: string | null
          form_name: string | null
          form_payload: Json | null
          icp_signals: Json | null
          id: string
          last_action_at: string | null
          last_touch_at: string | null
          last_touch_channel: string | null
          last_touch_outcome: string | null
          lead_type: string | null
          linkedin_company_size: string | null
          linkedin_url: string | null
          lost_reason: string | null
          meeting_at: string | null
          meeting_booked_at: string | null
          meeting_duration_min: number | null
          meeting_handoff: string | null
          meeting_invite_sent_at: string | null
          meeting_invite_sequence: number
          meeting_invite_uid: string | null
          meeting_qualificada_por: string | null
          meeting_realizada_em: string | null
          meeting_remarcacoes: number
          meeting_remarcada_em: string | null
          meeting_resultado: string | null
          meeting_temperatura: string | null
          mkt_ativo_id: string | null
          name: string
          next_action: string | null
          next_follow_up_at: string | null
          oculto_sdr: boolean
          original_company_name: string | null
          phone: string | null
          phone_key: string | null
          position: string | null
          priority: Database["public"]["Enums"]["lead_priority"]
          probable_pain: string | null
          rd_contact_id: string | null
          rd_deal_id: string | null
          rd_marketing_id: string | null
          rd_mkt_historico_em: string | null
          rd_org_id: string | null
          rd_owner: string | null
          rd_pipeline: string | null
          rd_status: string | null
          score: number
          sem_ia_automatica: boolean
          source: string | null
          stage_entered_at: string | null
          stage_id: string | null
          touch_count: number
          updated_at: string
          lead_is_rd_import: boolean | null
        }
        ComputedFields: "lead_is_rd_import"
        Insert: {
          ad_name?: string | null
          approach_result?: string | null
          assigned_to?: string | null
          bant?: NonNullable<Json>
          cadence_started_at?: string | null
          cadence_status?: string
          cadence_track?: string | null
          campaign?: string | null
          channel?: string | null
          company_description?: string | null
          company_id?: string | null
          company_linkedin?: string | null
          company_location?: string | null
          company_name?: string | null
          company_segment?: string | null
          company_size?: string | null
          company_summary?: string | null
          company_website?: string | null
          contact_id?: string | null
          converted_at?: string | null
          created_at?: string
          deal_id?: string | null
          demo_free?: boolean | null
          email?: string | null
          enriched_at?: string | null
          enrichment_status?: Database["public"]["Enums"]["enrichment_status"]
          executivo_id?: string | null
          exemplo?: boolean
          first_approach_at?: string | null
          form_name?: string | null
          form_payload?: Json | null
          icp_signals?: Json | null
          id?: string
          last_action_at?: string | null
          last_touch_at?: string | null
          last_touch_channel?: string | null
          last_touch_outcome?: string | null
          lead_type?: string | null
          linkedin_company_size?: string | null
          linkedin_url?: string | null
          lost_reason?: string | null
          meeting_at?: string | null
          meeting_booked_at?: string | null
          meeting_duration_min?: number | null
          meeting_handoff?: string | null
          meeting_invite_sent_at?: string | null
          meeting_invite_sequence?: number
          meeting_invite_uid?: string | null
          meeting_qualificada_por?: string | null
          meeting_realizada_em?: string | null
          meeting_remarcacoes?: number
          meeting_remarcada_em?: string | null
          meeting_resultado?: string | null
          meeting_temperatura?: string | null
          mkt_ativo_id?: string | null
          name: string
          next_action?: string | null
          next_follow_up_at?: string | null
          oculto_sdr?: boolean
          original_company_name?: string | null
          phone?: string | null
          phone_key?: never
          position?: string | null
          priority?: Database["public"]["Enums"]["lead_priority"]
          probable_pain?: string | null
          rd_contact_id?: string | null
          rd_deal_id?: string | null
          rd_marketing_id?: string | null
          rd_mkt_historico_em?: string | null
          rd_org_id?: string | null
          rd_owner?: string | null
          rd_pipeline?: string | null
          rd_status?: string | null
          score?: number
          sem_ia_automatica?: boolean
          source?: string | null
          stage_entered_at?: string | null
          stage_id?: string | null
          touch_count?: number
          updated_at?: string
        }
        Update: {
          ad_name?: string | null
          approach_result?: string | null
          assigned_to?: string | null
          bant?: NonNullable<Json>
          cadence_started_at?: string | null
          cadence_status?: string
          cadence_track?: string | null
          campaign?: string | null
          channel?: string | null
          company_description?: string | null
          company_id?: string | null
          company_linkedin?: string | null
          company_location?: string | null
          company_name?: string | null
          company_segment?: string | null
          company_size?: string | null
          company_summary?: string | null
          company_website?: string | null
          contact_id?: string | null
          converted_at?: string | null
          created_at?: string
          deal_id?: string | null
          demo_free?: boolean | null
          email?: string | null
          enriched_at?: string | null
          enrichment_status?: Database["public"]["Enums"]["enrichment_status"]
          executivo_id?: string | null
          exemplo?: boolean
          first_approach_at?: string | null
          form_name?: string | null
          form_payload?: Json | null
          icp_signals?: Json | null
          id?: string
          last_action_at?: string | null
          last_touch_at?: string | null
          last_touch_channel?: string | null
          last_touch_outcome?: string | null
          lead_type?: string | null
          linkedin_company_size?: string | null
          linkedin_url?: string | null
          lost_reason?: string | null
          meeting_at?: string | null
          meeting_booked_at?: string | null
          meeting_duration_min?: number | null
          meeting_handoff?: string | null
          meeting_invite_sent_at?: string | null
          meeting_invite_sequence?: number
          meeting_invite_uid?: string | null
          meeting_qualificada_por?: string | null
          meeting_realizada_em?: string | null
          meeting_remarcacoes?: number
          meeting_remarcada_em?: string | null
          meeting_resultado?: string | null
          meeting_temperatura?: string | null
          mkt_ativo_id?: string | null
          name?: string
          next_action?: string | null
          next_follow_up_at?: string | null
          oculto_sdr?: boolean
          original_company_name?: string | null
          phone?: string | null
          phone_key?: never
          position?: string | null
          priority?: Database["public"]["Enums"]["lead_priority"]
          probable_pain?: string | null
          rd_contact_id?: string | null
          rd_deal_id?: string | null
          rd_marketing_id?: string | null
          rd_mkt_historico_em?: string | null
          rd_org_id?: string | null
          rd_owner?: string | null
          rd_pipeline?: string | null
          rd_status?: string | null
          score?: number
          sem_ia_automatica?: boolean
          source?: string | null
          stage_entered_at?: string | null
          stage_id?: string | null
          touch_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_meeting_temperatura_fk"
            columns: ["meeting_temperatura"]
            isOneToOne: false
            referencedRelation: "sdr_temperaturas"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "leads_mkt_ativo_id_fkey"
            columns: ["mkt_ativo_id"]
            isOneToOne: false
            referencedRelation: "mkt_ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "stages"
            referencedColumns: ["id"]
          },
        ]
      }
      licencas_pda: {
        Row: {
          company_id: string | null
          created_at: string
          deal_id: string | null
          descricao: string
          id: string
          liberado_em: string | null
          liberado_por: string | null
          login_contato_id: string | null
          login_email: string | null
          observacao: string | null
          quantidade: number | null
          solicitado_em: string | null
          solicitado_por: string | null
          status: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          deal_id?: string | null
          descricao: string
          id?: string
          liberado_em?: string | null
          liberado_por?: string | null
          login_contato_id?: string | null
          login_email?: string | null
          observacao?: string | null
          quantidade?: number | null
          solicitado_em?: string | null
          solicitado_por?: string | null
          status?: string
          tipo?: string
          updated_at?: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          deal_id?: string | null
          descricao?: string
          id?: string
          liberado_em?: string | null
          liberado_por?: string | null
          login_contato_id?: string | null
          login_email?: string | null
          observacao?: string | null
          quantidade?: number | null
          solicitado_em?: string | null
          solicitado_por?: string | null
          status?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "licencas_pda_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licencas_pda_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licencas_pda_login_contato_id_fkey"
            columns: ["login_contato_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      lixeira_testes: {
        Row: {
          apagado_em: string
          dados: NonNullable<Json>
          id: number
          tabela: string
        }
        ComputedFields: never
        Insert: {
          apagado_em?: string
          dados: NonNullable<Json>
          id?: number
          tabela: string
        }
        Update: {
          apagado_em?: string
          dados?: NonNullable<Json>
          id?: number
          tabela?: string
        }
        Relationships: []
      }
      meta_ads_campanhas: {
        Row: {
          alterada_em: string | null
          atualizado_em: string
          campaign_id: string
          criada_em: string | null
          nome: string
          objetivo: string | null
          orcamento_diario: number | null
          orcamento_total: number | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          alterada_em?: string | null
          atualizado_em?: string
          campaign_id: string
          criada_em?: string | null
          nome: string
          objetivo?: string | null
          orcamento_diario?: number | null
          orcamento_total?: number | null
          status?: string | null
        }
        Update: {
          alterada_em?: string | null
          atualizado_em?: string
          campaign_id?: string
          criada_em?: string | null
          nome?: string
          objetivo?: string | null
          orcamento_diario?: number | null
          orcamento_total?: number | null
          status?: string | null
        }
        Relationships: []
      }
      meta_ads_diario: {
        Row: {
          ad_id: string
          ad_name: string | null
          adset_id: string | null
          adset_name: string | null
          atualizado_em: string
          campaign_id: string | null
          campaign_name: string | null
          cliques: number
          dia: string
          gasto: number
          impressoes: number
          leads: number
        }
        ComputedFields: never
        Insert: {
          ad_id: string
          ad_name?: string | null
          adset_id?: string | null
          adset_name?: string | null
          atualizado_em?: string
          campaign_id?: string | null
          campaign_name?: string | null
          cliques?: number
          dia: string
          gasto?: number
          impressoes?: number
          leads?: number
        }
        Update: {
          ad_id?: string
          ad_name?: string | null
          adset_id?: string | null
          adset_name?: string | null
          atualizado_em?: string
          campaign_id?: string | null
          campaign_name?: string | null
          cliques?: number
          dia?: string
          gasto?: number
          impressoes?: number
          leads?: number
        }
        Relationships: []
      }
      mkt_argumentos: {
        Row: {
          aprovado: boolean
          arquivado: boolean
          created_at: string
          criado_por: string | null
          fonte: string
          id: string
          produto_id: string | null
          texto: string
          tipo: string
          titulo: string
          turma_id: string | null
          updated_at: string
          valido_ate: string | null
        }
        ComputedFields: never
        Insert: {
          aprovado?: boolean
          arquivado?: boolean
          created_at?: string
          criado_por?: string | null
          fonte?: string
          id?: string
          produto_id?: string | null
          texto: string
          tipo: string
          titulo: string
          turma_id?: string | null
          updated_at?: string
          valido_ate?: string | null
        }
        Update: {
          aprovado?: boolean
          arquivado?: boolean
          created_at?: string
          criado_por?: string | null
          fonte?: string
          id?: string
          produto_id?: string | null
          texto?: string
          tipo?: string
          titulo?: string
          turma_id?: string | null
          updated_at?: string
          valido_ate?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mkt_argumentos_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_argumentos_turma_id_fkey"
            columns: ["turma_id"]
            isOneToOne: false
            referencedRelation: "turmas"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_ativos: {
        Row: {
          ativo: boolean
          chave: string
          created_at: string
          etapa_funil: string
          id: string
          nome: string
          regra_passagem: string
          sem_ia_automatica: boolean
          slug: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          chave: string
          created_at?: string
          etapa_funil?: string
          id?: string
          nome: string
          regra_passagem?: string
          sem_ia_automatica?: boolean
          slug: string
          tipo?: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          chave?: string
          created_at?: string
          etapa_funil?: string
          id?: string
          nome?: string
          regra_passagem?: string
          sem_ia_automatica?: boolean
          slug?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: []
      }
      mkt_conversoes: {
        Row: {
          acao: string | null
          aceita_contato: boolean
          ativo_id: string
          contact_id: string | null
          created_at: string
          email: string
          empresa: string | null
          id: string
          idempotencia: string
          ip: string | null
          lead_id: string | null
          nome: string | null
          origem_tecnica: string
          pagina_url: string | null
          respostas: NonNullable<Json>
          telefone: string | null
          user_agent: string | null
          utm_campaign: string | null
          utm_medium: string | null
          utm_source: string | null
        }
        ComputedFields: never
        Insert: {
          acao?: string | null
          aceita_contato?: boolean
          ativo_id: string
          contact_id?: string | null
          created_at?: string
          email: string
          empresa?: string | null
          id?: string
          idempotencia: string
          ip?: string | null
          lead_id?: string | null
          nome?: string | null
          origem_tecnica?: string
          pagina_url?: string | null
          respostas?: NonNullable<Json>
          telefone?: string | null
          user_agent?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Update: {
          acao?: string | null
          aceita_contato?: boolean
          ativo_id?: string
          contact_id?: string | null
          created_at?: string
          email?: string
          empresa?: string | null
          id?: string
          idempotencia?: string
          ip?: string | null
          lead_id?: string | null
          nome?: string | null
          origem_tecnica?: string
          pagina_url?: string | null
          respostas?: NonNullable<Json>
          telefone?: string | null
          user_agent?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mkt_conversoes_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "mkt_ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_conversoes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_conversoes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_limite_ip: {
        Row: {
          created_at: string
          id: number
          ip: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          ip: string
        }
        Update: {
          created_at?: string
          id?: number
          ip?: string
        }
        Relationships: []
      }
      mkt_plano_comentarios: {
        Row: {
          autor: string
          avisado_em: string | null
          bloqueante: boolean
          created_at: string
          id: string
          origem: string
          peca_chave: string | null
          plano_id: string
          resolvido: boolean
          resposta_de: string | null
          revisor_id: string | null
          texto: string
          trecho: string | null
          trecho_fim: number | null
          trecho_inicio: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          autor?: string
          avisado_em?: string | null
          bloqueante?: boolean
          created_at?: string
          id?: string
          origem?: string
          peca_chave?: string | null
          plano_id: string
          resolvido?: boolean
          resposta_de?: string | null
          revisor_id?: string | null
          texto: string
          trecho?: string | null
          trecho_fim?: number | null
          trecho_inicio?: number | null
          updated_at?: string
        }
        Update: {
          autor?: string
          avisado_em?: string | null
          bloqueante?: boolean
          created_at?: string
          id?: string
          origem?: string
          peca_chave?: string | null
          plano_id?: string
          resolvido?: boolean
          resposta_de?: string | null
          revisor_id?: string | null
          texto?: string
          trecho?: string | null
          trecho_fim?: number | null
          trecho_inicio?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mkt_plano_comentarios_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "mkt_planos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_plano_comentarios_resposta_de_fkey"
            columns: ["resposta_de"]
            isOneToOne: false
            referencedRelation: "mkt_plano_comentarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_plano_comentarios_revisor_id_fkey"
            columns: ["revisor_id"]
            isOneToOne: false
            referencedRelation: "mkt_plano_revisores"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_plano_revisores: {
        Row: {
          base_aprovada: Json | null
          created_at: string
          criado_por: string
          decidido_em: string | null
          email: string
          enviado_em: string | null
          expira_em: string
          id: string
          nome: string
          plano_id: string
          revogado_em: string | null
          status: string
          token_hash: string
          ultimo_acesso_em: string | null
          ultimo_aviso_em: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_aprovada?: Json | null
          created_at?: string
          criado_por: string
          decidido_em?: string | null
          email: string
          enviado_em?: string | null
          expira_em: string
          id?: string
          nome: string
          plano_id: string
          revogado_em?: string | null
          status?: string
          token_hash: string
          ultimo_acesso_em?: string | null
          ultimo_aviso_em?: string | null
          updated_at?: string
        }
        Update: {
          base_aprovada?: Json | null
          created_at?: string
          criado_por?: string
          decidido_em?: string | null
          email?: string
          enviado_em?: string | null
          expira_em?: string
          id?: string
          nome?: string
          plano_id?: string
          revogado_em?: string | null
          status?: string
          token_hash?: string
          ultimo_acesso_em?: string | null
          ultimo_aviso_em?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mkt_plano_revisores_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "mkt_planos"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_planos: {
        Row: {
          aprovado_em: string | null
          aprovado_por: string | null
          briefing: NonNullable<Json>
          briefing_texto: string
          created_at: string
          criado_por: string | null
          criados: NonNullable<Json>
          fim: string | null
          id: string
          inicio: string | null
          nome: string
          origem: string
          perguntas: NonNullable<Json>
          plano: NonNullable<Json>
          publicado_em: string | null
          resultados: NonNullable<Json>
          solicitante: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          briefing?: NonNullable<Json>
          briefing_texto?: string
          created_at?: string
          criado_por?: string | null
          criados?: NonNullable<Json>
          fim?: string | null
          id?: string
          inicio?: string | null
          nome: string
          origem?: string
          perguntas?: NonNullable<Json>
          plano?: NonNullable<Json>
          publicado_em?: string | null
          resultados?: NonNullable<Json>
          solicitante?: string
          status?: string
          updated_at?: string
        }
        Update: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          briefing?: NonNullable<Json>
          briefing_texto?: string
          created_at?: string
          criado_por?: string | null
          criados?: NonNullable<Json>
          fim?: string | null
          id?: string
          inicio?: string | null
          nome?: string
          origem?: string
          perguntas?: NonNullable<Json>
          plano?: NonNullable<Json>
          publicado_em?: string | null
          resultados?: NonNullable<Json>
          solicitante?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      mkt_revisor_eventos: {
        Row: {
          created_at: string
          detalhe: NonNullable<Json>
          id: string
          peca_chave: string | null
          plano_id: string
          revisor_id: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detalhe?: NonNullable<Json>
          id?: string
          peca_chave?: string | null
          plano_id: string
          revisor_id?: string | null
          tipo: string
        }
        Update: {
          created_at?: string
          detalhe?: NonNullable<Json>
          id?: string
          peca_chave?: string | null
          plano_id?: string
          revisor_id?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "mkt_revisor_eventos_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "mkt_planos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_revisor_eventos_revisor_id_fkey"
            columns: ["revisor_id"]
            isOneToOne: false
            referencedRelation: "mkt_plano_revisores"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_revisor_pecas: {
        Row: {
          anterior: Json | null
          conteudo: Json | null
          decidido_em: string | null
          hash: string
          mudou_em: string | null
          peca_chave: string
          revisor_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          anterior?: Json | null
          conteudo?: Json | null
          decidido_em?: string | null
          hash: string
          mudou_em?: string | null
          peca_chave: string
          revisor_id: string
          status?: string
        }
        Update: {
          anterior?: Json | null
          conteudo?: Json | null
          decidido_em?: string | null
          hash?: string
          mudou_em?: string | null
          peca_chave?: string
          revisor_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "mkt_revisor_pecas_revisor_id_fkey"
            columns: ["revisor_id"]
            isOneToOne: false
            referencedRelation: "mkt_plano_revisores"
            referencedColumns: ["id"]
          },
        ]
      }
      notificacoes: {
        Row: {
          corpo: string | null
          created_at: string
          criado_por: string | null
          deal_id: string | null
          id: string
          lida_em: string | null
          link: string | null
          tipo: string
          titulo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          corpo?: string | null
          created_at?: string
          criado_por?: string | null
          deal_id?: string | null
          id?: string
          lida_em?: string | null
          link?: string | null
          tipo: string
          titulo: string
          user_id: string
        }
        Update: {
          corpo?: string | null
          created_at?: string
          criado_por?: string | null
          deal_id?: string | null
          id?: string
          lida_em?: string | null
          link?: string | null
          tipo?: string
          titulo?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notificacoes_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_stages: {
        Row: {
          cor: string | null
          id: string
          kind: string
          nome: string
          ordem: number
          pipeline_id: string
          probabilidade: number
          slug: string
        }
        ComputedFields: never
        Insert: {
          cor?: string | null
          id?: string
          kind?: string
          nome: string
          ordem?: number
          pipeline_id: string
          probabilidade?: number
          slug: string
        }
        Update: {
          cor?: string | null
          id?: string
          kind?: string
          nome?: string
          ordem?: number
          pipeline_id?: string
          probabilidade?: number
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_stages_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
        ]
      }
      pipelines: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          ordem: number
          slug: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
          ordem?: number
          slug: string
          tipo: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          ordem?: number
          slug?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: []
      }
      previsao_ajustes: {
        Row: {
          ajustado_em: string
          ajustado_por: string | null
          executivo_user_id: string | null
          id: string
          periodo: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          ajustado_em?: string
          ajustado_por?: string | null
          executivo_user_id?: string | null
          id?: string
          periodo: string
          valor?: number
        }
        Update: {
          ajustado_em?: string
          ajustado_por?: string | null
          executivo_user_id?: string | null
          id?: string
          periodo?: string
          valor?: number
        }
        Relationships: []
      }
      products: {
        Row: {
          ativo: boolean
          categoria: string | null
          classificacao_fiscal: string | null
          created_at: string
          descricao: string | null
          id: string
          marca: string | null
          nome: string
          ordem: number
          parcelamento_max: number | null
          preco_tabela: number | null
          proposta_modelo_id: string | null
          rd_product_id: string | null
          subcategoria: string | null
          tipo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria?: string | null
          classificacao_fiscal?: string | null
          created_at?: string
          descricao?: string | null
          id?: string
          marca?: string | null
          nome: string
          ordem?: number
          parcelamento_max?: number | null
          preco_tabela?: number | null
          proposta_modelo_id?: string | null
          rd_product_id?: string | null
          subcategoria?: string | null
          tipo?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          categoria?: string | null
          classificacao_fiscal?: string | null
          created_at?: string
          descricao?: string | null
          id?: string
          marca?: string | null
          nome?: string
          ordem?: number
          parcelamento_max?: number | null
          preco_tabela?: number | null
          proposta_modelo_id?: string | null
          rd_product_id?: string | null
          subcategoria?: string | null
          tipo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_proposta_modelo_id_fkey"
            columns: ["proposta_modelo_id"]
            isOneToOne: false
            referencedRelation: "proposta_modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      proposta_acervo_slides: {
        Row: {
          ativo: boolean
          atualizado_em: string
          criado_em: string
          id: string
          imagem_url: string
          importacao: string
          ordem: number
          programa: string
          secao: string
          titulo: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          criado_em?: string
          id?: string
          imagem_url: string
          importacao: string
          ordem: number
          programa: string
          secao: string
          titulo?: string | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          criado_em?: string
          id?: string
          imagem_url?: string
          importacao?: string
          ordem?: number
          programa?: string
          secao?: string
          titulo?: string | null
        }
        Relationships: []
      }
      proposta_modelo_versoes: {
        Row: {
          conteudo: NonNullable<Json>
          created_at: string
          id: string
          modelo_id: string
          salvo_por: string | null
          versao: number
        }
        ComputedFields: never
        Insert: {
          conteudo: NonNullable<Json>
          created_at?: string
          id?: string
          modelo_id: string
          salvo_por?: string | null
          versao: number
        }
        Update: {
          conteudo?: NonNullable<Json>
          created_at?: string
          id?: string
          modelo_id?: string
          salvo_por?: string | null
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "proposta_modelo_versoes_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "proposta_modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      proposta_modelos: {
        Row: {
          ativo: boolean
          codigo_nfse: string | null
          condicoes: string
          cor: string
          created_at: string
          created_by: string | null
          descricao: string | null
          id: string
          introducao: string
          nome: string
          ordem: number
          origem: string
          padrao: boolean
          rodape: string
          secoes: NonNullable<Json>
          titulo: string
          updated_at: string
          updated_by: string | null
          validade_dias: number
          versao: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo_nfse?: string | null
          condicoes?: string
          cor?: string
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          id?: string
          introducao?: string
          nome: string
          ordem?: number
          origem?: string
          padrao?: boolean
          rodape?: string
          secoes?: NonNullable<Json>
          titulo?: string
          updated_at?: string
          updated_by?: string | null
          validade_dias?: number
          versao?: number
        }
        Update: {
          ativo?: boolean
          codigo_nfse?: string | null
          condicoes?: string
          cor?: string
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          id?: string
          introducao?: string
          nome?: string
          ordem?: number
          origem?: string
          padrao?: boolean
          rodape?: string
          secoes?: NonNullable<Json>
          titulo?: string
          updated_at?: string
          updated_by?: string | null
          validade_dias?: number
          versao?: number
        }
        Relationships: []
      }
      proposta_visitas: {
        Row: {
          id: string
          iniciada_em: string
          ip: string | null
          maior_slide: number
          proposta_id: string
          segundos: number
          sessao: string
          slides_vistos: number[]
          ultima_atividade_em: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          iniciada_em?: string
          ip?: string | null
          maior_slide?: number
          proposta_id: string
          segundos?: number
          sessao: string
          slides_vistos?: number[]
          ultima_atividade_em?: string | null
          user_agent?: string | null
        }
        Update: {
          id?: string
          iniciada_em?: string
          ip?: string | null
          maior_slide?: number
          proposta_id?: string
          segundos?: number
          sessao?: string
          slides_vistos?: number[]
          ultima_atividade_em?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "proposta_visitas_proposta_id_fkey"
            columns: ["proposta_id"]
            isOneToOne: false
            referencedRelation: "propostas"
            referencedColumns: ["id"]
          },
        ]
      }
      propostas: {
        Row: {
          aceita_em: string | null
          aceite: Json | null
          avisos_emails: string[]
          company_id: string | null
          contact_id: string | null
          conteudo: NonNullable<Json>
          created_at: string
          created_by: string | null
          deal_id: string
          enviada_em: string | null
          enviada_para: string | null
          enviada_por: string | null
          id: string
          modelo_id: string | null
          modelo_versao: number | null
          numero: number
          rd_proposal_id: string | null
          rd_public_url: string | null
          recusa_motivo: string | null
          recusada_em: string | null
          status: string
          token: string
          updated_at: string
          validade_ate: string | null
          valor_desconto: number
          valor_final: number
          valor_impostos: number
          valor_total: number
          versao: number
          visualizacoes: number
          visualizada_em: string | null
        }
        ComputedFields: never
        Insert: {
          aceita_em?: string | null
          aceite?: Json | null
          avisos_emails?: string[]
          company_id?: string | null
          contact_id?: string | null
          conteudo: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          deal_id: string
          enviada_em?: string | null
          enviada_para?: string | null
          enviada_por?: string | null
          id?: string
          modelo_id?: string | null
          modelo_versao?: number | null
          numero?: number
          rd_proposal_id?: string | null
          rd_public_url?: string | null
          recusa_motivo?: string | null
          recusada_em?: string | null
          status?: string
          token?: string
          updated_at?: string
          validade_ate?: string | null
          valor_desconto?: number
          valor_final?: number
          valor_impostos?: number
          valor_total?: number
          versao?: number
          visualizacoes?: number
          visualizada_em?: string | null
        }
        Update: {
          aceita_em?: string | null
          aceite?: Json | null
          avisos_emails?: string[]
          company_id?: string | null
          contact_id?: string | null
          conteudo?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          deal_id?: string
          enviada_em?: string | null
          enviada_para?: string | null
          enviada_por?: string | null
          id?: string
          modelo_id?: string | null
          modelo_versao?: number | null
          numero?: number
          rd_proposal_id?: string | null
          rd_public_url?: string | null
          recusa_motivo?: string | null
          recusada_em?: string | null
          status?: string
          token?: string
          updated_at?: string
          validade_ate?: string | null
          valor_desconto?: number
          valor_final?: number
          valor_impostos?: number
          valor_total?: number
          versao?: number
          visualizacoes?: number
          visualizada_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "propostas_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "propostas_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "propostas_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "proposta_modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      rd_contacts: {
        Row: {
          created_at: string
          email: string | null
          linkedin_url: string | null
          name: string
          owner_name: string | null
          phone: string | null
          position: string | null
          raw: NonNullable<Json>
          rd_id: string
          rd_org_id: string | null
          rd_org_name: string | null
          synced_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          linkedin_url?: string | null
          name: string
          owner_name?: string | null
          phone?: string | null
          position?: string | null
          raw?: NonNullable<Json>
          rd_id: string
          rd_org_id?: string | null
          rd_org_name?: string | null
          synced_at?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          linkedin_url?: string | null
          name?: string
          owner_name?: string | null
          phone?: string | null
          position?: string | null
          raw?: NonNullable<Json>
          rd_id?: string
          rd_org_id?: string | null
          rd_org_name?: string | null
          synced_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      rd_deals: {
        Row: {
          amount: number | null
          campaign_name: string | null
          created_at: string
          name: string
          owner_name: string | null
          pipeline: string | null
          raw: NonNullable<Json>
          rd_contact_id: string | null
          rd_created_at: string | null
          rd_id: string
          rd_org_id: string | null
          rd_org_name: string | null
          source_name: string | null
          stage: string | null
          status: string | null
          synced_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          campaign_name?: string | null
          created_at?: string
          name: string
          owner_name?: string | null
          pipeline?: string | null
          raw?: NonNullable<Json>
          rd_contact_id?: string | null
          rd_created_at?: string | null
          rd_id: string
          rd_org_id?: string | null
          rd_org_name?: string | null
          source_name?: string | null
          stage?: string | null
          status?: string | null
          synced_at?: string
          updated_at?: string
        }
        Update: {
          amount?: number | null
          campaign_name?: string | null
          created_at?: string
          name?: string
          owner_name?: string | null
          pipeline?: string | null
          raw?: NonNullable<Json>
          rd_contact_id?: string | null
          rd_created_at?: string | null
          rd_id?: string
          rd_org_id?: string | null
          rd_org_name?: string | null
          source_name?: string | null
          stage?: string | null
          status?: string | null
          synced_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      rd_marketing_conexao: {
        Row: {
          access_token: string | null
          conectado_em: string | null
          conectado_por: string | null
          expira_em: string | null
          id: number
          refresh_token: string | null
          state: string | null
          state_em: string | null
          ultimo_erro: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          conectado_em?: string | null
          conectado_por?: string | null
          expira_em?: string | null
          id?: number
          refresh_token?: string | null
          state?: string | null
          state_em?: string | null
          ultimo_erro?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          conectado_em?: string | null
          conectado_por?: string | null
          expira_em?: string | null
          id?: number
          refresh_token?: string | null
          state?: string | null
          state_em?: string | null
          ultimo_erro?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      rd_oauth_tokens: {
        Row: {
          access_token: string
          connected_at: string
          connected_by: string | null
          expires_at: string
          id: boolean
          refresh_token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          connected_at?: string
          connected_by?: string | null
          expires_at: string
          id?: boolean
          refresh_token: string
          updated_at?: string
        }
        Update: {
          access_token?: string
          connected_at?: string
          connected_by?: string | null
          expires_at?: string
          id?: boolean
          refresh_token?: string
          updated_at?: string
        }
        Relationships: []
      }
      rd_organizations: {
        Row: {
          cnpj: string | null
          created_at: string
          lifecycle: string | null
          name: string
          owner_name: string | null
          raw: NonNullable<Json>
          rd_id: string
          segment: string | null
          site_url: string | null
          synced_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cnpj?: string | null
          created_at?: string
          lifecycle?: string | null
          name: string
          owner_name?: string | null
          raw?: NonNullable<Json>
          rd_id: string
          segment?: string | null
          site_url?: string | null
          synced_at?: string
          updated_at?: string
        }
        Update: {
          cnpj?: string | null
          created_at?: string
          lifecycle?: string | null
          name?: string
          owner_name?: string | null
          raw?: NonNullable<Json>
          rd_id?: string
          segment?: string | null
          site_url?: string | null
          synced_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      rd_regras_de_dono: {
        Row: {
          nome_rd: string
          sem_dono: boolean
          updated_at: string
          updated_by: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          nome_rd: string
          sem_dono?: boolean
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Update: {
          nome_rd?: string
          sem_dono?: boolean
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      registros_mesclados: {
        Row: {
          entidade: string
          fica_id: string
          id: string
          mesclado_em: string
          mesclado_por: string | null
          movidos: NonNullable<Json>
          sai_dados: NonNullable<Json>
          sai_id: string
          sai_nome: string | null
          sai_rd_id: string | null
        }
        ComputedFields: never
        Insert: {
          entidade: string
          fica_id: string
          id?: string
          mesclado_em?: string
          mesclado_por?: string | null
          movidos?: NonNullable<Json>
          sai_dados: NonNullable<Json>
          sai_id: string
          sai_nome?: string | null
          sai_rd_id?: string | null
        }
        Update: {
          entidade?: string
          fica_id?: string
          id?: string
          mesclado_em?: string
          mesclado_por?: string | null
          movidos?: NonNullable<Json>
          sai_dados?: NonNullable<Json>
          sai_id?: string
          sai_nome?: string | null
          sai_rd_id?: string | null
        }
        Relationships: []
      }
      relatorios_compartilhados: {
        Row: {
          acessos: number
          created_at: string
          criado_por: string
          email_ids: string[]
          expira_em: string | null
          foto: Json | null
          foto_em: string | null
          id: string
          marca: string
          modo: string
          plano_id: string | null
          revogado_em: string | null
          senha_hash: string | null
          tipo: string
          titulo: string
          token_hash: string
          ultimo_acesso_em: string | null
          updated_at: string
          whatsapp_ids: string[]
        }
        ComputedFields: never
        Insert: {
          acessos?: number
          created_at?: string
          criado_por: string
          email_ids?: string[]
          expira_em?: string | null
          foto?: Json | null
          foto_em?: string | null
          id?: string
          marca?: string
          modo?: string
          plano_id?: string | null
          revogado_em?: string | null
          senha_hash?: string | null
          tipo: string
          titulo: string
          token_hash: string
          ultimo_acesso_em?: string | null
          updated_at?: string
          whatsapp_ids?: string[]
        }
        Update: {
          acessos?: number
          created_at?: string
          criado_por?: string
          email_ids?: string[]
          expira_em?: string | null
          foto?: Json | null
          foto_em?: string | null
          id?: string
          marca?: string
          modo?: string
          plano_id?: string | null
          revogado_em?: string | null
          senha_hash?: string | null
          tipo?: string
          titulo?: string
          token_hash?: string
          ultimo_acesso_em?: string | null
          updated_at?: string
          whatsapp_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "relatorios_compartilhados_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "mkt_planos"
            referencedColumns: ["id"]
          },
        ]
      }
      relatorios_salvos: {
        Row: {
          compartilhado: boolean
          created_at: string
          criado_por: string
          id: string
          nome: string
          pergunta: string | null
          spec: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          compartilhado?: boolean
          created_at?: string
          criado_por?: string
          id?: string
          nome: string
          pergunta?: string | null
          spec: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          compartilhado?: boolean
          created_at?: string
          criado_por?: string
          id?: string
          nome?: string
          pergunta?: string | null
          spec?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      requerimento_sessoes: {
        Row: {
          created_at: string
          data: string | null
          formato: string | null
          horario: string | null
          id: string
          local: string | null
          ordem: number
          requerimento_id: string
          status: string
          titulo: string
          trainer_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: string | null
          formato?: string | null
          horario?: string | null
          id?: string
          local?: string | null
          ordem?: number
          requerimento_id: string
          status?: string
          titulo: string
          trainer_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          data?: string | null
          formato?: string | null
          horario?: string | null
          id?: string
          local?: string | null
          ordem?: number
          requerimento_id?: string
          status?: string
          titulo?: string
          trainer_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "requerimento_sessoes_requerimento_id_fkey"
            columns: ["requerimento_id"]
            isOneToOne: false
            referencedRelation: "requerimentos"
            referencedColumns: ["id"]
          },
        ]
      }
      requerimento_trainers: {
        Row: {
          requerimento_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          requerimento_id: string
          user_id: string
        }
        Update: {
          requerimento_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "requerimento_trainers_requerimento_id_fkey"
            columns: ["requerimento_id"]
            isOneToOne: false
            referencedRelation: "requerimentos"
            referencedColumns: ["id"]
          },
        ]
      }
      requerimentos: {
        Row: {
          apoio_adm_id: string | null
          base_avaliacao: string | null
          briefing_em: string | null
          briefing_texto: string | null
          carga_horaria: string | null
          cidade_uf: string | null
          company_id: string | null
          conclusao_em: string | null
          conclusao_texto: string | null
          contexto_cliente: string | null
          contratante_area: string | null
          contratante_cargo: string | null
          contratante_email: string | null
          contratante_nome: string | null
          contratante_telefone: string | null
          created_at: string
          criado_por: string | null
          data_texto: string | null
          deal_id: string | null
          formato: string | null
          horario_texto: string | null
          id: string
          lista_participantes_url: string | null
          local: string | null
          logistica: NonNullable<Json>
          materiais: boolean | null
          numero: number
          objetivo: string | null
          observacoes_adm: string | null
          plataforma: string | null
          plataforma_transmissao: string | null
          product_id: string | null
          produtos_avaliacao: string | null
          publico: string | null
          quantidade: string | null
          servico: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          apoio_adm_id?: string | null
          base_avaliacao?: string | null
          briefing_em?: string | null
          briefing_texto?: string | null
          carga_horaria?: string | null
          cidade_uf?: string | null
          company_id?: string | null
          conclusao_em?: string | null
          conclusao_texto?: string | null
          contexto_cliente?: string | null
          contratante_area?: string | null
          contratante_cargo?: string | null
          contratante_email?: string | null
          contratante_nome?: string | null
          contratante_telefone?: string | null
          created_at?: string
          criado_por?: string | null
          data_texto?: string | null
          deal_id?: string | null
          formato?: string | null
          horario_texto?: string | null
          id?: string
          lista_participantes_url?: string | null
          local?: string | null
          logistica?: NonNullable<Json>
          materiais?: boolean | null
          numero?: number
          objetivo?: string | null
          observacoes_adm?: string | null
          plataforma?: string | null
          plataforma_transmissao?: string | null
          product_id?: string | null
          produtos_avaliacao?: string | null
          publico?: string | null
          quantidade?: string | null
          servico: string
          status?: string
          updated_at?: string
        }
        Update: {
          apoio_adm_id?: string | null
          base_avaliacao?: string | null
          briefing_em?: string | null
          briefing_texto?: string | null
          carga_horaria?: string | null
          cidade_uf?: string | null
          company_id?: string | null
          conclusao_em?: string | null
          conclusao_texto?: string | null
          contexto_cliente?: string | null
          contratante_area?: string | null
          contratante_cargo?: string | null
          contratante_email?: string | null
          contratante_nome?: string | null
          contratante_telefone?: string | null
          created_at?: string
          criado_por?: string | null
          data_texto?: string | null
          deal_id?: string | null
          formato?: string | null
          horario_texto?: string | null
          id?: string
          lista_participantes_url?: string | null
          local?: string | null
          logistica?: NonNullable<Json>
          materiais?: boolean | null
          numero?: number
          objetivo?: string | null
          observacoes_adm?: string | null
          plataforma?: string | null
          plataforma_transmissao?: string | null
          product_id?: string | null
          produtos_avaliacao?: string | null
          publico?: string | null
          quantidade?: string | null
          servico?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "requerimentos_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimentos_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimentos_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      resumos_conta: {
        Row: {
          company_id: string
          gerado_em: string
          gerado_por: string | null
          modelo: string | null
          texto: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          gerado_em?: string
          gerado_por?: string | null
          modelo?: string | null
          texto: string
        }
        Update: {
          company_id?: string
          gerado_em?: string
          gerado_por?: string | null
          modelo?: string | null
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "resumos_conta_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      reunioes_analisadas: {
        Row: {
          atualizado_em: string
          campos: NonNullable<Json>
          company_id: string | null
          conduzida_por: string | null
          conduzida_por_email: string | null
          conduzida_por_nome: string | null
          contact_id: string | null
          criado_em: string
          deal_id: string | null
          externo_id: string
          id: string
          lead_id: string | null
          linha_do_tempo_em: string | null
          link: string | null
          origem: string
          participante_email: string | null
          participante_nome: string | null
          proximo_passo: string | null
          proximo_passo_em: string | null
          realizada_em: string | null
          resumo: string | null
          tarefa_em: string | null
          tipo: string
          titulo: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          campos?: NonNullable<Json>
          company_id?: string | null
          conduzida_por?: string | null
          conduzida_por_email?: string | null
          conduzida_por_nome?: string | null
          contact_id?: string | null
          criado_em?: string
          deal_id?: string | null
          externo_id: string
          id?: string
          lead_id?: string | null
          linha_do_tempo_em?: string | null
          link?: string | null
          origem?: string
          participante_email?: string | null
          participante_nome?: string | null
          proximo_passo?: string | null
          proximo_passo_em?: string | null
          realizada_em?: string | null
          resumo?: string | null
          tarefa_em?: string | null
          tipo?: string
          titulo?: string | null
        }
        Update: {
          atualizado_em?: string
          campos?: NonNullable<Json>
          company_id?: string | null
          conduzida_por?: string | null
          conduzida_por_email?: string | null
          conduzida_por_nome?: string | null
          contact_id?: string | null
          criado_em?: string
          deal_id?: string | null
          externo_id?: string
          id?: string
          lead_id?: string | null
          linha_do_tempo_em?: string | null
          link?: string | null
          origem?: string
          participante_email?: string | null
          participante_nome?: string | null
          proximo_passo?: string | null
          proximo_passo_em?: string | null
          realizada_em?: string | null
          resumo?: string | null
          tarefa_em?: string | null
          tipo?: string
          titulo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reunioes_analisadas_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reunioes_analisadas_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reunioes_analisadas_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reunioes_analisadas_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      revisao_valores: {
        Row: {
          company_id: string | null
          criado_em: string
          deal_id: string
          empresa: string | null
          fechado_em: string | null
          negocio: string | null
          preco_tipico: number | null
          produto: string | null
          rd_deal_id: string | null
          revisado_em: string | null
          revisado_por: string | null
          status: string
          sugestao: number | null
          valor_final: number | null
          valor_original: number
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          criado_em?: string
          deal_id: string
          empresa?: string | null
          fechado_em?: string | null
          negocio?: string | null
          preco_tipico?: number | null
          produto?: string | null
          rd_deal_id?: string | null
          revisado_em?: string | null
          revisado_por?: string | null
          status?: string
          sugestao?: number | null
          valor_final?: number | null
          valor_original: number
        }
        Update: {
          company_id?: string | null
          criado_em?: string
          deal_id?: string
          empresa?: string | null
          fechado_em?: string | null
          negocio?: string | null
          preco_tipico?: number | null
          produto?: string | null
          rd_deal_id?: string | null
          revisado_em?: string | null
          revisado_por?: string | null
          status?: string
          sugestao?: number | null
          valor_final?: number | null
          valor_original?: number
        }
        Relationships: [
          {
            foreignKeyName: "revisao_valores_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: true
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      salescoach_campos: {
        Row: {
          criado_em: string
          key: string
          label: string
          options: Json | null
          type: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          key: string
          label: string
          options?: Json | null
          type?: string
        }
        Update: {
          criado_em?: string
          key?: string
          label?: string
          options?: Json | null
          type?: string
        }
        Relationships: []
      }
      sdr_jornada_envios: {
        Row: {
          created_at: string
          enviado_em: string | null
          erro: string | null
          id: string
          lead_id: string
          message_id: string | null
          passo: string
          reuniao_em: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enviado_em?: string | null
          erro?: string | null
          id?: string
          lead_id: string
          message_id?: string | null
          passo: string
          reuniao_em: string
          status?: string
        }
        Update: {
          created_at?: string
          enviado_em?: string | null
          erro?: string | null
          id?: string
          lead_id?: string
          message_id?: string | null
          passo?: string
          reuniao_em?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "sdr_jornada_envios_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      sdr_metas: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          meta_agendas: number | null
          meta_qualificadas: number | null
          observacao: string | null
          periodo: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          meta_agendas?: number | null
          meta_qualificadas?: number | null
          observacao?: string | null
          periodo?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          meta_agendas?: number | null
          meta_qualificadas?: number | null
          observacao?: string | null
          periodo?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      sdr_temperaturas: {
        Row: {
          ativa: boolean
          created_at: string
          ordem: number
          qualifica: boolean
          rotulo: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativa?: boolean
          created_at?: string
          ordem?: number
          qualifica?: boolean
          rotulo: string
          slug: string
          updated_at?: string
        }
        Update: {
          ativa?: boolean
          created_at?: string
          ordem?: number
          qualifica?: boolean
          rotulo?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      sinaleira_runs: {
        Row: {
          bases_coletadas: number
          bases_total: number
          contas_total: number
          cores: NonNullable<Json>
          data_rodada: string
          error_message: string | null
          etapa_atual: string | null
          finished_at: string | null
          id: string
          pendencias: NonNullable<Json>
          progresso_pct: number
          run_id: string
          sheet_tab_name: string | null
          sheet_url: string | null
          started_at: string
          status: string
          sync_compass_status: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bases_coletadas?: number
          bases_total?: number
          contas_total?: number
          cores?: NonNullable<Json>
          data_rodada: string
          error_message?: string | null
          etapa_atual?: string | null
          finished_at?: string | null
          id?: string
          pendencias?: NonNullable<Json>
          progresso_pct?: number
          run_id: string
          sheet_tab_name?: string | null
          sheet_url?: string | null
          started_at?: string
          status: string
          sync_compass_status?: Json | null
          updated_at?: string
        }
        Update: {
          bases_coletadas?: number
          bases_total?: number
          contas_total?: number
          cores?: NonNullable<Json>
          data_rodada?: string
          error_message?: string | null
          etapa_atual?: string | null
          finished_at?: string | null
          id?: string
          pendencias?: NonNullable<Json>
          progresso_pct?: number
          run_id?: string
          sheet_tab_name?: string | null
          sheet_url?: string | null
          started_at?: string
          status?: string
          sync_compass_status?: Json | null
          updated_at?: string
        }
        Relationships: []
      }
      stages: {
        Row: {
          color: string
          created_at: string
          id: string
          is_terminal: boolean
          name: string
          position: number
          slug: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          is_terminal?: boolean
          name: string
          position: number
          slug: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          is_terminal?: boolean
          name?: string
          position?: number
          slug?: string
        }
        Relationships: []
      }
      tarefas: {
        Row: {
          company_id: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          feita_em: string | null
          feita_por: string | null
          id: string
          notas: string | null
          owner_id: string
          status: string
          tipo: string
          titulo: string
          updated_at: string
          vence_em: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          feita_em?: string | null
          feita_por?: string | null
          id?: string
          notas?: string | null
          owner_id: string
          status?: string
          tipo?: string
          titulo: string
          updated_at?: string
          vence_em: string
        }
        Update: {
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          feita_em?: string | null
          feita_por?: string | null
          id?: string
          notas?: string | null
          owner_id?: string
          status?: string
          tipo?: string
          titulo?: string
          updated_at?: string
          vence_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "tarefas_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tarefas_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          ativo: boolean
          cor: string
          created_at: string
          created_by: string | null
          descricao: string | null
          modulo: string | null
          nome: string
          ordem: number
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          cor?: string
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          modulo?: string | null
          nome: string
          ordem?: number
          slug: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cor?: string
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          modulo?: string | null
          nome?: string
          ordem?: number
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      ticket_comments: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          id: string
          interno: boolean
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          id?: string
          interno?: boolean
          ticket_id: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          id?: string
          interno?: boolean
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_comments_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      tickets: {
        Row: {
          categoria: string | null
          company_id: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          descricao: string | null
          id: string
          numero: number
          origem: string | null
          pipeline_id: string | null
          prioridade: string
          resolved_at: string | null
          responsavel_id: string | null
          sla_due_at: string | null
          stage_id: string | null
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          id?: string
          numero?: number
          origem?: string | null
          pipeline_id?: string | null
          prioridade?: string
          resolved_at?: string | null
          responsavel_id?: string | null
          sla_due_at?: string | null
          stage_id?: string | null
          titulo: string
          updated_at?: string
        }
        Update: {
          categoria?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          id?: string
          numero?: number
          origem?: string | null
          pipeline_id?: string | null
          prioridade?: string
          resolved_at?: string | null
          responsavel_id?: string | null
          sla_due_at?: string | null
          stage_id?: string | null
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tickets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      turma_inscricoes: {
        Row: {
          aprovado_em: string | null
          aprovado_por: string | null
          checkin_em: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          deal_id: string | null
          id: string
          motivo: string | null
          participante_email: string | null
          participante_nome: string
          participante_telefone: string | null
          status: string
          turma_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          checkin_em?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          id?: string
          motivo?: string | null
          participante_email?: string | null
          participante_nome: string
          participante_telefone?: string | null
          status?: string
          turma_id: string
          updated_at?: string
        }
        Update: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          checkin_em?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          id?: string
          motivo?: string | null
          participante_email?: string | null
          participante_nome?: string
          participante_telefone?: string | null
          status?: string
          turma_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "turma_inscricoes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turma_inscricoes_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turma_inscricoes_turma_id_fkey"
            columns: ["turma_id"]
            isOneToOne: false
            referencedRelation: "turmas"
            referencedColumns: ["id"]
          },
        ]
      }
      turmas: {
        Row: {
          created_at: string
          created_by: string | null
          fim: string | null
          formato: string | null
          horario: string | null
          id: string
          inicio: string | null
          kickoff_em: string | null
          link_acesso: string | null
          local: string | null
          nome: string
          observacoes: string | null
          product_id: string | null
          status: string
          trainer_id: string | null
          updated_at: string
          vagas: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          fim?: string | null
          formato?: string | null
          horario?: string | null
          id?: string
          inicio?: string | null
          kickoff_em?: string | null
          link_acesso?: string | null
          local?: string | null
          nome: string
          observacoes?: string | null
          product_id?: string | null
          status?: string
          trainer_id?: string | null
          updated_at?: string
          vagas?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          fim?: string | null
          formato?: string | null
          horario?: string | null
          id?: string
          inicio?: string | null
          kickoff_em?: string | null
          link_acesso?: string | null
          local?: string | null
          nome?: string
          observacoes?: string | null
          product_id?: string | null
          status?: string
          trainer_id?: string | null
          updated_at?: string
          vagas?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "turmas_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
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
      user_teams: {
        Row: {
          access: string[]
          created_at: string
          id: string
          team: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access?: string[]
          created_at?: string
          id?: string
          team: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access?: string[]
          created_at?: string
          id?: string
          team?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_teams_team_fkey"
            columns: ["team"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["slug"]
          },
        ]
      }
      uso_eventos: {
        Row: {
          created_at: string
          detalhe: string | null
          id: number
          origem_id: string | null
          reconstruido: boolean
          rota: string | null
          sessao: string
          tipo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detalhe?: string | null
          id?: never
          origem_id?: string | null
          reconstruido?: boolean
          rota?: string | null
          sessao: string
          tipo: string
          user_id: string
        }
        Update: {
          created_at?: string
          detalhe?: string | null
          id?: never
          origem_id?: string | null
          reconstruido?: boolean
          rota?: string | null
          sessao?: string
          tipo?: string
          user_id?: string
        }
        Relationships: []
      }
      visoes_salvas: {
        Row: {
          atualizado_em: string
          criado_em: string
          filtros: NonNullable<Json>
          id: string
          nome: string
          objeto: string
          ordem: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          criado_em?: string
          filtros?: NonNullable<Json>
          id?: string
          nome: string
          objeto: string
          ordem?: number
          user_id?: string
        }
        Update: {
          atualizado_em?: string
          criado_em?: string
          filtros?: NonNullable<Json>
          id?: string
          nome?: string
          objeto?: string
          ordem?: number
          user_id?: string
        }
        Relationships: []
      }
      weekly_digests: {
        Row: {
          content_html: string
          content_summary: string | null
          created_at: string
          error_message: string | null
          id: string
          sent_at: string | null
          stats: NonNullable<Json>
          status: string
          subject: string
          updated_at: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          content_html: string
          content_summary?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          sent_at?: string | null
          stats?: NonNullable<Json>
          status?: string
          subject: string
          updated_at?: string
          week_start: string
        }
        Update: {
          content_html?: string
          content_summary?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          sent_at?: string | null
          stats?: NonNullable<Json>
          status?: string
          subject?: string
          updated_at?: string
          week_start?: string
        }
        Relationships: []
      }
      whatsapp_accounts: {
        Row: {
          access_token: string | null
          created_at: string
          espelhada: boolean
          id: string
          is_default: boolean
          label: string | null
          lead_type_scope: string[] | null
          metadata: NonNullable<Json>
          owner_user_id: string | null
          phone_number: string
          provider: string
          provider_base_url: string | null
          provider_instance_id: string | null
          status: string
          updated_at: string
          visible_to_user_ids: string[] | null
          webhook_secret: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          created_at?: string
          espelhada?: boolean
          id?: string
          is_default?: boolean
          label?: string | null
          lead_type_scope?: string[] | null
          metadata?: NonNullable<Json>
          owner_user_id?: string | null
          phone_number: string
          provider?: string
          provider_base_url?: string | null
          provider_instance_id?: string | null
          status?: string
          updated_at?: string
          visible_to_user_ids?: string[] | null
          webhook_secret?: string
        }
        Update: {
          access_token?: string | null
          created_at?: string
          espelhada?: boolean
          id?: string
          is_default?: boolean
          label?: string | null
          lead_type_scope?: string[] | null
          metadata?: NonNullable<Json>
          owner_user_id?: string | null
          phone_number?: string
          provider?: string
          provider_base_url?: string | null
          provider_instance_id?: string | null
          status?: string
          updated_at?: string
          visible_to_user_ids?: string[] | null
          webhook_secret?: string
        }
        Relationships: []
      }
      whatsapp_automation_logs: {
        Row: {
          created_at: string
          error: string | null
          executed_at: string | null
          id: string
          lead_id: string | null
          message_id: string | null
          rule_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          executed_at?: string | null
          id?: string
          lead_id?: string | null
          message_id?: string | null
          rule_id?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          error?: string | null
          executed_at?: string | null
          id?: string
          lead_id?: string | null
          message_id?: string | null
          rule_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_automation_logs_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_automation_logs_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_automation_logs_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_automation_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_automation_rules: {
        Row: {
          account_id: string | null
          active: boolean
          created_at: string
          created_by: string | null
          delay_minutes: number
          id: string
          name: string
          template_id: string | null
          trigger_config: NonNullable<Json>
          trigger_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          active?: boolean
          created_at?: string
          created_by?: string | null
          delay_minutes?: number
          id?: string
          name: string
          template_id?: string | null
          trigger_config?: NonNullable<Json>
          trigger_type: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          active?: boolean
          created_at?: string
          created_by?: string | null
          delay_minutes?: number
          id?: string
          name?: string
          template_id?: string | null
          trigger_config?: NonNullable<Json>
          trigger_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_automation_rules_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_automation_rules_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_campaign_messages: {
        Row: {
          campaign_id: string
          created_at: string
          error: string | null
          id: string
          lead_id: string
          message_id: string | null
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          error?: string | null
          id?: string
          lead_id: string
          message_id?: string | null
          sent_at?: string | null
          status?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          error?: string | null
          id?: string
          lead_id?: string
          message_id?: string | null
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_campaign_messages_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_campaign_messages_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_campaign_messages_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_campaigns: {
        Row: {
          account_id: string | null
          audience_filters: NonNullable<Json>
          completed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          plano_id: string | null
          scheduled_at: string | null
          started_at: string | null
          status: string
          template_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          audience_filters?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          plano_id?: string | null
          scheduled_at?: string | null
          started_at?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          audience_filters?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          plano_id?: string | null
          scheduled_at?: string | null
          started_at?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_campaigns_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_campaigns_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "mkt_planos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_campaigns_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_contacts: {
        Row: {
          created_at: string
          id: string
          last_message_at: string | null
          lead_id: string | null
          name: string | null
          opt_in: boolean
          phone: string
          phone_key: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_message_at?: string | null
          lead_id?: string | null
          name?: string | null
          opt_in?: boolean
          phone: string
          phone_key?: never
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_message_at?: string | null
          lead_id?: string | null
          name?: string | null
          opt_in?: boolean
          phone?: string
          phone_key?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_contacts_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_conversations: {
        Row: {
          account_id: string | null
          ai_summary: string | null
          ai_summary_at: string | null
          area: string
          area_alterada_em: string | null
          area_motivo: string | null
          assigned_user_id: string | null
          assumed_at: string | null
          assumed_by_user_id: string | null
          client_uid: string | null
          contact_id: string | null
          created_at: string
          id: string
          last_message_at: string | null
          last_preview: string | null
          lead_id: string | null
          papel_manual: string | null
          status: string
          temperature: string | null
          temperature_at: string | null
          temperature_reason: string | null
          unread_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          ai_summary?: string | null
          ai_summary_at?: string | null
          area?: string
          area_alterada_em?: string | null
          area_motivo?: string | null
          assigned_user_id?: string | null
          assumed_at?: string | null
          assumed_by_user_id?: string | null
          client_uid?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          last_message_at?: string | null
          last_preview?: string | null
          lead_id?: string | null
          papel_manual?: string | null
          status?: string
          temperature?: string | null
          temperature_at?: string | null
          temperature_reason?: string | null
          unread_count?: number
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          ai_summary?: string | null
          ai_summary_at?: string | null
          area?: string
          area_alterada_em?: string | null
          area_motivo?: string | null
          assigned_user_id?: string | null
          assumed_at?: string | null
          assumed_by_user_id?: string | null
          client_uid?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          last_message_at?: string | null
          last_preview?: string | null
          lead_id?: string | null
          papel_manual?: string | null
          status?: string
          temperature?: string | null
          temperature_at?: string | null
          temperature_reason?: string | null
          unread_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_conversations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_conversations_client_uid_fkey"
            columns: ["client_uid"]
            isOneToOne: false
            referencedRelation: "cs_clients"
            referencedColumns: ["client_uid"]
          },
          {
            foreignKeyName: "whatsapp_conversations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_conversations_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_fup_enrollments: {
        Row: {
          completed_at: string | null
          current_step: number
          enrolled_at: string
          id: string
          last_error: string | null
          last_step_at: string | null
          lead_id: string
          next_run_at: string | null
          sequence_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          current_step?: number
          enrolled_at?: string
          id?: string
          last_error?: string | null
          last_step_at?: string | null
          lead_id: string
          next_run_at?: string | null
          sequence_id: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          current_step?: number
          enrolled_at?: string
          id?: string
          last_error?: string | null
          last_step_at?: string | null
          lead_id?: string
          next_run_at?: string | null
          sequence_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_fup_enrollments_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_fup_enrollments_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_fup_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_fup_sequences: {
        Row: {
          account_id: string | null
          active: boolean
          audience_filters: NonNullable<Json>
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          stop_on_reply: boolean
          stop_on_stage_ids: string[]
          trigger_config: NonNullable<Json>
          trigger_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          active?: boolean
          audience_filters?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          stop_on_reply?: boolean
          stop_on_stage_ids?: string[]
          trigger_config?: NonNullable<Json>
          trigger_type: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          active?: boolean
          audience_filters?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          stop_on_reply?: boolean
          stop_on_stage_ids?: string[]
          trigger_config?: NonNullable<Json>
          trigger_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_fup_sequences_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_fup_steps: {
        Row: {
          created_at: string
          delay_hours: number
          id: string
          sequence_id: string
          step_order: number
          template_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delay_hours?: number
          id?: string
          sequence_id: string
          step_order: number
          template_id: string
        }
        Update: {
          created_at?: string
          delay_hours?: number
          id?: string
          sequence_id?: string
          step_order?: number
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_fup_steps_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_fup_sequences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_fup_steps_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_messages: {
        Row: {
          body: string | null
          conversation_id: string
          created_at: string
          delivered_at: string | null
          error: string | null
          id: string
          lead_id: string | null
          media_mime: string | null
          media_url: string | null
          message_type: string
          metadata: NonNullable<Json>
          provider_message_id: string | null
          read_at: string | null
          sender_type: string
          sender_user_id: string | null
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          conversation_id: string
          created_at?: string
          delivered_at?: string | null
          error?: string | null
          id?: string
          lead_id?: string | null
          media_mime?: string | null
          media_url?: string | null
          message_type?: string
          metadata?: NonNullable<Json>
          provider_message_id?: string | null
          read_at?: string | null
          sender_type: string
          sender_user_id?: string | null
          sent_at?: string | null
          status?: string
        }
        Update: {
          body?: string | null
          conversation_id?: string
          created_at?: string
          delivered_at?: string | null
          error?: string | null
          id?: string
          lead_id?: string | null
          media_mime?: string | null
          media_url?: string | null
          message_type?: string
          metadata?: NonNullable<Json>
          provider_message_id?: string | null
          read_at?: string | null
          sender_type?: string
          sender_user_id?: string | null
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_messages_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_templates: {
        Row: {
          body: string
          buttons: NonNullable<Json>
          category: string | null
          created_at: string
          created_by: string | null
          footer_text: string | null
          header_media_url: string | null
          header_text: string | null
          header_type: string | null
          id: string
          language: string
          meta_last_synced_at: string | null
          meta_template_id: string | null
          name: string
          plano_id: string | null
          provider_template_name: string | null
          rejection_reason: string | null
          status: string
          updated_at: string
          valido_ate: string | null
          variables: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          body: string
          buttons?: NonNullable<Json>
          category?: string | null
          created_at?: string
          created_by?: string | null
          footer_text?: string | null
          header_media_url?: string | null
          header_text?: string | null
          header_type?: string | null
          id?: string
          language?: string
          meta_last_synced_at?: string | null
          meta_template_id?: string | null
          name: string
          plano_id?: string | null
          provider_template_name?: string | null
          rejection_reason?: string | null
          status?: string
          updated_at?: string
          valido_ate?: string | null
          variables?: NonNullable<Json>
        }
        Update: {
          body?: string
          buttons?: NonNullable<Json>
          category?: string | null
          created_at?: string
          created_by?: string | null
          footer_text?: string | null
          header_media_url?: string | null
          header_text?: string | null
          header_type?: string | null
          id?: string
          language?: string
          meta_last_synced_at?: string | null
          meta_template_id?: string | null
          name?: string
          plano_id?: string | null
          provider_template_name?: string | null
          rejection_reason?: string | null
          status?: string
          updated_at?: string
          valido_ate?: string | null
          variables?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_templates_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "mkt_planos"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_webhook_events: {
        Row: {
          account_id: string | null
          field: string
          id: string
          payload: NonNullable<Json>
          received_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          field: string
          id?: string
          payload?: NonNullable<Json>
          received_at?: string
        }
        Update: {
          account_id?: string | null
          field?: string
          id?: string
          payload?: NonNullable<Json>
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_webhook_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      alertas_das_contas: {
        Args: Record<PropertyKey, never>
        Returns: {
          alerta: string
          area: string
          company_id: string
          empresa: string
          qtd: number
        }[]
      }
      assistente_colunas: {
        Args: { _tabelas: string[] }
        Returns: {
          coluna: string
          tabela: string
          tipo: string
        }[]
      }
      assunto_base: { Args: { _s: string }; Returns: string }
      automacao_condicao_sql: {
        Args: { _c: Json; _entidade: string }
        Returns: string
      }
      automacao_contar_publico: {
        Args: { _condicoes: Json; _entidade: string }
        Returns: number
      }
      automacao_expr: {
        Args: { _campo: string; _entidade: string }
        Returns: Record<string, unknown>
      }
      automacao_filtrar: {
        Args: {
          _automacao?: string
          _condicoes: Json
          _entidade: string
          _ids?: string[]
          _limite?: number
        }
        Returns: string[]
      }
      automacao_negocios_parados: {
        Args: { _dias: number; _limite?: number }
        Returns: {
          deal_id: string
          ultima: string
        }[]
      }
      can_access_lead: { Args: { _lead_id: string }; Returns: boolean }
      can_access_module: {
        Args: {
          _team: Database["public"]["Enums"]["app_team"]
          _user_id: string
        }
        Returns: boolean
      }
      can_view_wa_account: { Args: { _account_id: string }; Returns: boolean }
      carteira_definir_dono: {
        Args: { _deal_id: string; _origem?: string }
        Returns: Json
      }
      carteiras_sem_dono: {
        Args: Record<PropertyKey, never>
        Returns: {
          abertos: number
          empresas: number
          ganhos: number
          negocios: number
          nome: string
        }[]
      }
      ciclo_de_vida_calculado: { Args: { _company: string }; Returns: string }
      comissao_responder: {
        Args: { _aprova: boolean; _fechamento: string; _texto: string }
        Returns: undefined
      }
      cs_ausente_hoje: { Args: { _user: string }; Returns: boolean }
      cs_cadencia_impressao: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      cs_can_see_client: { Args: { _client_uid: string }; Returns: boolean }
      cs_channel_requires_evidence: {
        Args: { _channel: string }
        Returns: boolean
      }
      cs_contact_for_phone: {
        Args: { _phone: string }
        Returns: {
          client_uid: string
          contact_id: string
        }[]
      }
      cs_enviar_cliente_ganho: {
        Args: { _deal_id: string; _origem?: string }
        Returns: Json
      }
      cs_enviar_ganhos_pendentes: { Args: { _dias?: number }; Returns: Json }
      cs_escalation_config: { Args: Record<PropertyKey, never>; Returns: Json }
      cs_escalations: {
        Args: Record<PropertyKey, never>
        Returns: {
          acted: boolean
          client_uid: string
          days_late: number
          due_at: string
          kind: string
          last_action_at: string
          owner_id: string
          reason: string
          ref_id: string
          title: string
        }[]
      }
      cs_evidence_config: { Args: Record<PropertyKey, never>; Returns: Json }
      cs_find_evidence: {
        Args: { _channel: string; _client_uid: string; _since: string }
        Returns: {
          event_id: string
          occurred_at: string
          title: string
        }[]
      }
      cs_gen_client_uid: { Args: Record<PropertyKey, never>; Returns: string }
      cs_inicio_operacao: { Args: Record<PropertyKey, never>; Returns: string }
      cs_phone_digits: { Args: { _v: string }; Returns: string }
      cs_refresh_escalations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cs_settle_meetings: { Args: Record<PropertyKey, never>; Returns: number }
      cs_signal_context: {
        Args: { _at: string; _client_uid: string }
        Returns: Json
      }
      cs_stage_from_contract:
        | {
            Args: { _start: string }
            Returns: Database["public"]["Enums"]["cs_journey_stage"]
          }
        | {
            Args: { _renewal?: string; _start: string }
            Returns: Database["public"]["Enums"]["cs_journey_stage"]
          }
      cs_texto_do_card_pela_cor: {
        Args: { _cor: string }
        Returns: {
          title: string
          urgency: string
        }[]
      }
      cs_trazer_pessoas_da_empresa: {
        Args: { _client_uid?: string; _contact_id?: string }
        Returns: number
      }
      deal_data_ganho: {
        Args: {
          _deal: Omit<
            Database["public"]["Tables"]["deals"]["Row"],
            Database["public"]["Tables"]["deals"]["ComputedFields"]
          >
        }
        Returns: string
      }
      definir_ciclo_de_vida: {
        Args: { _ciclo: string; _company: string; _motivo?: string }
        Returns: string
      }
      definir_probabilidade_da_etapa: {
        Args: { _pct: number; _stage: string }
        Returns: undefined
      }
      desativar_empresas: {
        Args: { _ativo?: boolean; _ids: string[] }
        Returns: number
      }
      descongelar_negocios: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      dominio_corporativo: {
        Args: { _email: string; _site: string }
        Returns: string
      }
      e_trainer: { Args: { _user_id: string }; Returns: boolean }
      email_condicao_ok: {
        Args: { alvo: string; op: string; v: string }
        Returns: boolean
      }
      email_contar_abertura: { Args: { _token: string }; Returns: undefined }
      email_reengajamento: {
        Args: { ate?: string; criterio: string; origem: string }
        Returns: {
          email: string
          empresa: string
          lead_id: string
          nome: string
        }[]
      }
      email_reengajamento_contagem: {
        Args: { ate?: string; criterio: string; origem: string }
        Returns: number
      }
      email_segmento_base: {
        Args: { limite?: number; regras: Json }
        Returns: {
          email: string
          empresa: string
          lead_id: string
          nome: string
        }[]
      }
      email_segmento_contagem: { Args: { regras: Json }; Returns: number }
      email_segmento_leads: {
        Args: { limite?: number; regras: Json }
        Returns: {
          email: string
          empresa: string
          lead_id: string
          nome: string
        }[]
      }
      email_valores_campo: {
        Args: { campo: string }
        Returns: {
          total: number
          valor: string
        }[]
      }
      empresa_chave: { Args: { _nome: string }; Returns: string }
      empresa_em_atraso: {
        Args: { _company: string }
        Returns: {
          mais_antiga: string
          parcelas: number
          valor: number
        }[]
      }
      empresas_da_base: {
        Args: Record<PropertyKey, never>
        Returns: {
          cidade: string
          cnpj: string
          contatos: number
          estado: string
          id: string
          negocios_abertos: number
          negocios_ganhos: number
          nome: string
          owner_user_id: string
          sdr_user_id: string
          segmento: string
          ultimo_negocio: string
        }[]
      }
      empresas_parecidas: {
        Args: { _limite?: number }
        Returns: {
          cidade: string
          cliente: boolean
          cnpj: string
          contatos: number
          criado_em: string
          dominio: string
          estado: string
          filiais: number
          grupo: string
          id: string
          leads: number
          mae_id: string
          mae_nome: string
          motivo: string
          negocios: number
          nome: string
          rd_org_id: string
          uid: string
        }[]
      }
      etapa_encerra_cadencia: { Args: { _stage: string }; Returns: boolean }
      fonte_derivada_do_negocio: {
        Args: {
          _company: string
          _contact: string
          _criado: string
          _fonte_original: string
          _id: string
          _rd_deal: string
          _tipo: string
        }
        Returns: Json
      }
      fonte_legivel: {
        Args: { _canal?: string; _fonte: string }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_team: {
        Args: {
          _team: Database["public"]["Enums"]["app_team"]
          _user_id: string
        }
        Returns: boolean
      }
      ids_da_gestao: { Args: Record<PropertyKey, never>; Returns: string[] }
      importar_analistas_pda: {
        Args: { _importacao: string; _linhas: Json }
        Returns: Json
      }
      is_manager: { Args: { _user_id: string }; Returns: boolean }
      is_super_admin: { Args: { _user_id: string }; Returns: boolean }
      juntar_fichas_da_empresa: { Args: { _company: string }; Returns: number }
      lead_is_rd_import: {
        Args: {
          l: Omit<
            Database["public"]["Tables"]["leads"]["Row"],
            Database["public"]["Tables"]["leads"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      leads_da_carteira: { Args: { _execs: string[] }; Returns: string[] }
      ligar_filiais: {
        Args: { _filhas: string[]; _grupo: string; _mae: string }
        Returns: Json
      }
      mescla_dinheiro: { Args: { _a: number; _b: number }; Returns: number }
      mescla_reapontar: {
        Args: {
          _coluna: unknown
          _fica: string
          _sai: string
          _tabela: unknown
        }
        Returns: number
      }
      mescla_reapontar_fks: {
        Args: { _alvo: unknown; _fica: string; _sai: string }
        Returns: Json
      }
      mescla_texto: { Args: { _a: string; _b: string }; Returns: string }
      mescla_textos: { Args: { _a: string[]; _b: string[] }; Returns: string[] }
      mesclar_clientes_cs: {
        Args: { _fica: string; _sai: string }
        Returns: Json
      }
      mesclar_empresas: { Args: { _fica: string; _sai: string }; Returns: Json }
      mesclar_registros: {
        Args: { _entidade: string; _fica: string; _sais: string[] }
        Returns: Json
      }
      mkt_cliques_por_link: {
        Args: { _ids: string[] }
        Returns: {
          campanha_id: string
          cliques: number
          humanos: number
          unicos: number
          url: string
        }[]
      }
      mkt_devolver_plano: {
        Args: { _id: string; _texto: string; _versao: string }
        Returns: Json
      }
      mkt_estimativa_plano: {
        Args: { _pecas: Json; _publicos: Json }
        Returns: Json
      }
      mkt_funil_plano: {
        Args: { _limite?: number; _offset?: number; _plano: string }
        Returns: Json
      }
      mkt_janela_plano: {
        Args: { _plano: string }
        Returns: Record<string, unknown>
      }
      mkt_linha_do_tempo: {
        Args: { _emails: string[]; _whats: string[] }
        Returns: {
          aberturas: number
          cliques: number
          dia: string
          envios: number
          respostas: number
        }[]
      }
      mkt_linha_por_hora: {
        Args: { _emails: string[] }
        Returns: {
          aberturas: number
          cliques: number
          envios: number
          hora: string
        }[]
      }
      mkt_plano_sem_hora: { Args: { _p: Json }; Returns: Json }
      mkt_pode_ver_resultados: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      mkt_primeira_abertura_humana: {
        Args: {
          _aberto: string
          _clicado: string
          _enviado: string
          _envio: string
          _ultima: string
        }
        Returns: string
      }
      mkt_primeiro_clique_humano: {
        Args: { _clicado: string; _enviado: string; _envio: string }
        Returns: string
      }
      mkt_publicar_etapa2: {
        Args: { _id: string; _registros: Json; _versao: string }
        Returns: Json
      }
      mkt_publicar_plano: {
        Args: { _id: string; _registros: Json; _versao: string }
        Returns: Json
      }
      mkt_registrar_tentativa: {
        Args: { _ip: string; _janela_min: number; _max: number }
        Returns: boolean
      }
      mkt_resultados_email: {
        Args: { _ids: string[] }
        Returns: {
          aberturas: number
          aberturas_brutas: number
          assunto: string
          campanha_id: string
          cliques: number
          cliques_brutos: number
          descadastros: number
          enviados: number
          falhas: number
          iniciada_em: string
          nome: string
          respostas: number
          status: string
        }[]
      }
      mkt_resultados_whatsapp: {
        Args: { _ids: string[] }
        Returns: {
          botoes: Json
          campanha_id: string
          entregues: number
          enviados: number
          falhas: number
          lidos: number
          nome: string
          respostas: number
          status: string
        }[]
      }
      mkt_resumo_planos: {
        Args: Record<PropertyKey, never>
        Returns: {
          aberturas: number
          cliques: number
          enviados: number
          negocios: number
          plano_id: string
          respostas: number
        }[]
      }
      nome_empresa_normalizado: { Args: { _nome: string }; Returns: string }
      notas_da_empresa: {
        Args: { _company: string }
        Returns: {
          emitida_em: string
          numero: string
          origem: string
          status: string
          valor: number
        }[]
      }
      notificar_faturamento: {
        Args: {
          _corpo: string
          _deal_id: string
          _link: string
          _tipo: string
          _titulo: string
        }
        Returns: number
      }
      notificar_usuarios: {
        Args: {
          _corpo: string
          _deal_id: string
          _link: string
          _tipo: string
          _titulo: string
          _users: string[]
        }
        Returns: number
      }
      passar_lead_para_executivo: {
        Args: {
          _executivo: string
          _lead: string
          _nome?: string
          _valor?: number
        }
        Returns: string
      }
      phone_key: { Args: { raw: string }; Returns: string }
      pode_ajustar_previsao: { Args: { _user_id: string }; Returns: boolean }
      pode_faturar: { Args: { _user_id: string }; Returns: boolean }
      pode_mesclar_registros: { Args: { _user_id?: string }; Returns: boolean }
      pode_propor: { Args: { _user_id: string }; Returns: boolean }
      pode_ver_caixa: {
        Args: { _owner: string; _viewer: string }
        Returns: boolean
      }
      pode_ver_conversa_wa: {
        Args: { _account_id: string; _assigned: string; _lead_id: string }
        Returns: boolean
      }
      pode_ver_empresas: { Args: { _user_id: string }; Returns: boolean }
      pode_ver_fatura: { Args: { _deal_id: string }; Returns: boolean }
      pode_ver_requerimento: { Args: { _req: string }; Returns: boolean }
      preencher_fontes_derivadas: {
        Args: { _limite?: number }
        Returns: number
      }
      rd_atualizar_nomes_empresas: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      reabrir_grupo_de_parecidas: { Args: { _grupo: string }; Returns: Json }
      recalcular_ciclo_de_vida: { Args: { _company?: string }; Returns: number }
      sync_user_roles: { Args: { _user_id: string }; Returns: undefined }
      team_access_types: { Args: { _modulo: string }; Returns: string[] }
      trainer_do_requerimento: {
        Args: { _req: string; _user: string }
        Returns: boolean
      }
      trainer_registra_requerimento: {
        Args: {
          _briefing_em: string
          _briefing_texto: string
          _conclusao_em: string
          _conclusao_texto: string
          _req: string
        }
        Returns: undefined
      }
      trainer_status_sessao: {
        Args: { _sessao: string; _status: string }
        Returns: undefined
      }
      transferir_carteira: {
        Args: {
          _destino: string
          _empresas?: boolean
          _negocios?: string
          _nome: string
        }
        Returns: {
          empresas: number
          negocios: number
        }[]
      }
      trocar_responsavel: {
        Args: {
          _campo: string
          _destino: string
          _entidade: string
          _ids: string[]
          _motivo?: string
        }
        Returns: number
      }
      turma_checkin: {
        Args: { _inscricao: string; _presente: boolean }
        Returns: undefined
      }
      uso_resumo: {
        Args: { p_ate: string; p_de: string }
        Returns: {
          dias_ativos: number
          minutos_ativos: number
          paginas: number
          primeiro: string
          reconstruidos: number
          sessoes: number
          ultimo: string
          user_id: string
        }[]
      }
      uso_telas: {
        Args: { p_ate: string; p_de: string }
        Returns: {
          n: number
          rota: string
          user_id: string
        }[]
      }
      uso_ultimo_acesso: {
        Args: Record<PropertyKey, never>
        Returns: {
          ultimo: string
          user_id: string
        }[]
      }
      venda_para_cs: { Args: { _deal: string }; Returns: string }
      vincular_lead: { Args: { _lead: string }; Returns: undefined }
      vincular_leads_pendentes: { Args: { _limite?: number }; Returns: number }
    }
    Enums: {
      app_role: "super_admin" | "gestao" | "executivo" | "sdr" | "trainer"
      app_team: "comercial" | "cs" | "administrativo"
      cs_client_type: "empresa" | "consultoria" | "pessoa_fisica"
      cs_contact_origin:
        | "manual"
        | "email_bcc"
        | "pda_api"
        | "linkedin"
        | "empresa"
      cs_journey_stage: "onboarding" | "ativacao" | "renovacao" | "sem_data"
      cs_origin: "marketing" | "indicacao" | "outbound" | "renovacao"
      cs_signal:
        | "verde"
        | "amarelo"
        | "vermelho"
        | "sem_dado"
        | "preto"
        | "azul"
      enrichment_status: "pending" | "found" | "not_found" | "manual"
      lead_priority: "alta" | "media" | "baixa" | "fora_icp" | "pendente"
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
      app_role: ["super_admin", "gestao", "executivo", "sdr", "trainer"],
      app_team: ["comercial", "cs", "administrativo"],
      cs_client_type: ["empresa", "consultoria", "pessoa_fisica"],
      cs_contact_origin: [
        "manual",
        "email_bcc",
        "pda_api",
        "linkedin",
        "empresa",
      ],
      cs_journey_stage: ["onboarding", "ativacao", "renovacao", "sem_data"],
      cs_origin: ["marketing", "indicacao", "outbound", "renovacao"],
      cs_signal: ["verde", "amarelo", "vermelho", "sem_dado", "preto", "azul"],
      enrichment_status: ["pending", "found", "not_found", "manual"],
      lead_priority: ["alta", "media", "baixa", "fora_icp", "pendente"],
    },
  },
} as const
