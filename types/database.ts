
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "addon_offers": {
                  Row: {
                    "addon_price": number,"is_active": boolean,"max_qty": number,"product_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "addon_price": number,"is_active"?: boolean,"max_qty": number,"product_id": string,"updated_at"?: string
                  }
                  Update: {
                    "addon_price"?: number,"is_active"?: boolean,"max_qty"?: number,"product_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "addon_offers_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"admin_audit_log": {
                  Row: {
                    "action": string,"actor_id": string,"after_value": string | null,"amount": number | null,"before_value": string | null,"created_at": string,"id": string,"needs_review": boolean,"target_id": string,"target_label": string,"target_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id": string,"after_value"?: string | null,"amount"?: number | null,"before_value"?: string | null,"created_at"?: string,"id"?: string,"needs_review"?: boolean,"target_id": string,"target_label"?: string,"target_type": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string,"after_value"?: string | null,"amount"?: number | null,"before_value"?: string | null,"created_at"?: string,"id"?: string,"needs_review"?: boolean,"target_id"?: string,"target_label"?: string,"target_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_audit_log_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"admin_audit_reviews": {
                  Row: {
                    "audit_id": string,"created_at": string,"reviewer_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audit_id": string,"created_at"?: string,"reviewer_id": string
                  }
                  Update: {
                    "audit_id"?: string,"created_at"?: string,"reviewer_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_audit_reviews_audit_id_fkey"
      columns: ["audit_id"]
isOneToOne: true
      referencedRelation: "admin_audit_log"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "admin_audit_reviews_reviewer_id_fkey"
      columns: ["reviewer_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"admin_inbox_reads": {
                  Row: {
                    "item_key": string,"read_at": string,"staff_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "item_key": string,"read_at"?: string,"staff_id": string
                  }
                  Update: {
                    "item_key"?: string,"read_at"?: string,"staff_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_inbox_reads_staff_id_fkey"
      columns: ["staff_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"birthday_gifts": {
                  Row: {
                    "created_at": string,"gift_year": number,"id": string,"member_id": string,"points": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"gift_year": number,"id"?: string,"member_id": string,"points": number
                  }
                  Update: {
                    "created_at"?: string,"gift_year"?: number,"id"?: string,"member_id"?: string,"points"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "birthday_gifts_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"bundle_items": {
                  Row: {
                    "bundle_id": string,"product_id": string,"qty": number
                  }
                  ComputedFields: never
                  Insert: {
                    "bundle_id": string,"product_id": string,"qty": number
                  }
                  Update: {
                    "bundle_id"?: string,"product_id"?: string,"qty"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "bundle_items_bundle_id_fkey"
      columns: ["bundle_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bundle_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"chat_turns": {
                  Row: {
                    "answer": string,"created_at": string,"followed_up_at": string | null,"followed_up_by": string | null,"id": string,"intent": string,"latency_ms": number | null,"member_id": string | null,"needs_followup": boolean,"question": string,"session_id": string,"tier": number
                  }
                  ComputedFields: never
                  Insert: {
                    "answer": string,"created_at"?: string,"followed_up_at"?: string | null,"followed_up_by"?: string | null,"id"?: string,"intent": string,"latency_ms"?: number | null,"member_id"?: string | null,"needs_followup"?: boolean,"question": string,"session_id": string,"tier": number
                  }
                  Update: {
                    "answer"?: string,"created_at"?: string,"followed_up_at"?: string | null,"followed_up_by"?: string | null,"id"?: string,"intent"?: string,"latency_ms"?: number | null,"member_id"?: string | null,"needs_followup"?: boolean,"question"?: string,"session_id"?: string,"tier"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_turns_followed_up_by_fkey"
      columns: ["followed_up_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chat_turns_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"coupons": {
                  Row: {
                    "category": string | null,"code": string,"created_at": string,"ends_at": string,"id": string,"is_active": boolean,"kind": string,"max_discount": number | null,"min_subtotal": number,"starts_at": string,"title": string,"value": number
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string | null,"code": string,"created_at"?: string,"ends_at": string,"id"?: string,"is_active"?: boolean,"kind": string,"max_discount"?: number | null,"min_subtotal"?: number,"starts_at"?: string,"title": string,"value": number
                  }
                  Update: {
                    "category"?: string | null,"code"?: string,"created_at"?: string,"ends_at"?: string,"id"?: string,"is_active"?: boolean,"kind"?: string,"max_discount"?: number | null,"min_subtotal"?: number,"starts_at"?: string,"title"?: string,"value"?: number
                  }
                  Relationships: [
                    
                  ]
                },"favorites": {
                  Row: {
                    "created_at": string,"member_id": string,"product_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"member_id": string,"product_id": string
                  }
                  Update: {
                    "created_at"?: string,"member_id"?: string,"product_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "favorites_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "favorites_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"gift_box_settings": {
                  Row: {
                    "lead_days": number,"min_order_qty": number,"product_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "lead_days"?: number,"min_order_qty": number,"product_id": string,"updated_at"?: string
                  }
                  Update: {
                    "lead_days"?: number,"min_order_qty"?: number,"product_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gift_box_settings_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"gift_requests": {
                  Row: {
                    "contact_name": string,"contact_phone": string,"created_at": string,"id": string,"member_id": string | null,"note": string,"number": string,"product_id": string,"qty": number,"request_key": string,"status": string,"subtotal": number,"unit_price": number,"wanted_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_name": string,"contact_phone": string,"created_at"?: string,"id"?: string,"member_id"?: string | null,"note"?: string,"number": string,"product_id": string,"qty": number,"request_key": string,"status"?: string,"subtotal": number,"unit_price": number,"wanted_on": string
                  }
                  Update: {
                    "contact_name"?: string,"contact_phone"?: string,"created_at"?: string,"id"?: string,"member_id"?: string | null,"note"?: string,"number"?: string,"product_id"?: string,"qty"?: number,"request_key"?: string,"status"?: string,"subtotal"?: number,"unit_price"?: number,"wanted_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gift_requests_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gift_requests_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"inventory_lots": {
                  Row: {
                    "expires_on": string,"id": string,"location_id": string,"lot_no": string,"product_id": string,"qty": number,"recalled_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "expires_on": string,"id"?: string,"location_id": string,"lot_no": string,"product_id": string,"qty": number,"recalled_at"?: string | null
                  }
                  Update: {
                    "expires_on"?: string,"id"?: string,"location_id"?: string,"lot_no"?: string,"product_id"?: string,"qty"?: number,"recalled_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_lots_location_id_fkey"
      columns: ["location_id"]
isOneToOne: false
      referencedRelation: "locations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_lots_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"locations": {
                  Row: {
                    "id": string,"name": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id": string,"name": string,"type": string
                  }
                  Update: {
                    "id"?: string,"name"?: string,"type"?: string
                  }
                  Relationships: [
                    
                  ]
                },"lot_recalls": {
                  Row: {
                    "created_at": string,"id": string,"lot_key": string,"lot_no": string,"members_notified": number,"orders_count": number,"orders_short": number,"product_name": string,"reason": string,"recalled_by": string,"recalled_by_name": string,"reservations_moved": number,"_recall_json": Json | null
                  }
                  ComputedFields: "_recall_json"
                  Insert: {
                    "created_at"?: string,"id"?: string,"lot_key": string,"lot_no": string,"members_notified": number,"orders_count": number,"orders_short": number,"product_name": string,"reason": string,"recalled_by": string,"recalled_by_name": string,"reservations_moved": number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"lot_key"?: string,"lot_no"?: string,"members_notified"?: number,"orders_count"?: number,"orders_short"?: number,"product_name"?: string,"reason"?: string,"recalled_by"?: string,"recalled_by_name"?: string,"reservations_moved"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "lot_recalls_recalled_by_fkey"
      columns: ["recalled_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"member_birthdays": {
                  Row: {
                    "birth_day": number,"birth_month": number,"changes_used": number,"member_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "birth_day": number,"birth_month": number,"changes_used"?: number,"member_id": string,"updated_at"?: string
                  }
                  Update: {
                    "birth_day"?: number,"birth_month"?: number,"changes_used"?: number,"member_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_birthdays_member_id_fkey"
      columns: ["member_id"]
isOneToOne: true
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"member_coupons": {
                  Row: {
                    "coupon_id": string,"granted_at": string,"id": string,"member_id": string,"order_id": string | null,"status": string,"used_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "coupon_id": string,"granted_at"?: string,"id"?: string,"member_id": string,"order_id"?: string | null,"status"?: string,"used_at"?: string | null
                  }
                  Update: {
                    "coupon_id"?: string,"granted_at"?: string,"id"?: string,"member_id"?: string,"order_id"?: string | null,"status"?: string,"used_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_coupons_coupon_id_fkey"
      columns: ["coupon_id"]
isOneToOne: false
      referencedRelation: "coupons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "member_coupons_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "member_coupons_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"member_tier_changes": {
                  Row: {
                    "created_at": string,"from_tier": string,"id": string,"member_id": string,"reason": string,"spend": number,"to_tier": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"from_tier": string,"id"?: string,"member_id": string,"reason": string,"spend": number,"to_tier": string
                  }
                  Update: {
                    "created_at"?: string,"from_tier"?: string,"id"?: string,"member_id"?: string,"reason"?: string,"spend"?: number,"to_tier"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_tier_changes_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"member_tiers": {
                  Row: {
                    "member_id": string,"spend": number,"tier": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "member_id": string,"spend"?: number,"tier"?: string,"updated_at"?: string
                  }
                  Update: {
                    "member_id"?: string,"spend"?: number,"tier"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_tiers_member_id_fkey"
      columns: ["member_id"]
isOneToOne: true
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"members": {
                  Row: {
                    "created_at": string,"disabled_at": string | null,"display_name": string,"id": string,"line_user_id": string | null,"phone": string | null,"points": number,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"disabled_at"?: string | null,"display_name"?: string,"id": string,"line_user_id"?: string | null,"phone"?: string | null,"points"?: number,"role"?: string
                  }
                  Update: {
                    "created_at"?: string,"disabled_at"?: string | null,"display_name"?: string,"id"?: string,"line_user_id"?: string | null,"phone"?: string | null,"points"?: number,"role"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notification_deliveries": {
                  Row: {
                    "attempts": number,"channel": string,"created_at": string,"id": string,"last_error": string | null,"next_attempt_at": string | null,"notification_id": string,"sent_at": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"channel"?: string,"created_at"?: string,"id"?: string,"last_error"?: string | null,"next_attempt_at"?: string | null,"notification_id": string,"sent_at"?: string | null,"status"?: string
                  }
                  Update: {
                    "attempts"?: number,"channel"?: string,"created_at"?: string,"id"?: string,"last_error"?: string | null,"next_attempt_at"?: string | null,"notification_id"?: string,"sent_at"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_deliveries_notification_id_fkey"
      columns: ["notification_id"]
isOneToOne: false
      referencedRelation: "notifications"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"member_id": string,"order_id": string | null,"point_entry_id": string | null,"product_id": string | null,"read_at": string | null,"recall_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"member_id": string,"order_id"?: string | null,"point_entry_id"?: string | null,"product_id"?: string | null,"read_at"?: string | null,"recall_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"member_id"?: string,"order_id"?: string | null,"point_entry_id"?: string | null,"product_id"?: string | null,"read_at"?: string | null,"recall_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_point_entry_id_fkey"
      columns: ["point_entry_id"]
isOneToOne: false
      referencedRelation: "point_ledger"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_recall_id_fkey"
      columns: ["recall_id"]
isOneToOne: false
      referencedRelation: "lot_recalls"
      referencedColumns: ["id"]
    }
                  ]
                },"order_gifts": {
                  Row: {
                    "name": string,"order_id": string,"product_id": string,"qty": number
                  }
                  ComputedFields: never
                  Insert: {
                    "name": string,"order_id": string,"product_id": string,"qty": number
                  }
                  Update: {
                    "name"?: string,"order_id"?: string,"product_id"?: string,"qty"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_gifts_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_gifts_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "addon_qty": number,"components": Json | null,"name": string,"order_id": string,"product_id": string,"qty": number,"unit_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "addon_qty"?: number,"components"?: Json | null,"name": string,"order_id": string,"product_id": string,"qty": number,"unit_price": number
                  }
                  Update: {
                    "addon_qty"?: number,"components"?: Json | null,"name"?: string,"order_id"?: string,"product_id"?: string,"qty"?: number,"unit_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"order_lot_allocations": {
                  Row: {
                    "lot_id": string,"order_id": string,"product_id": string,"qty": number
                  }
                  ComputedFields: never
                  Insert: {
                    "lot_id": string,"order_id": string,"product_id": string,"qty": number
                  }
                  Update: {
                    "lot_id"?: string,"order_id"?: string,"product_id"?: string,"qty"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_lot_allocations_lot_id_fkey"
      columns: ["lot_id"]
isOneToOne: false
      referencedRelation: "inventory_lots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_lot_allocations_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_lot_allocations_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"order_refunds": {
                  Row: {
                    "amount": number,"created_at": string,"due_at": string,"id": string,"order_id": string,"refunded_at": string | null,"refunded_by": string | null,"return_id": string | null,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"due_at": string,"id"?: string,"order_id": string,"refunded_at"?: string | null,"refunded_by"?: string | null,"return_id"?: string | null,"source": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"due_at"?: string,"id"?: string,"order_id"?: string,"refunded_at"?: string | null,"refunded_by"?: string | null,"return_id"?: string | null,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_refunds_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_refunds_refunded_by_fkey"
      columns: ["refunded_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_refunds_return_id_fkey"
      columns: ["return_id"]
isOneToOne: true
      referencedRelation: "order_returns"
      referencedColumns: ["id"]
    }
                  ]
                },"order_return_items": {
                  Row: {
                    "condition": string,"disposition": string,"id": number,"lot_id": string | null,"product_id": string,"qty": number,"return_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "condition": string,"disposition": string,"id"?: never,"lot_id"?: string | null,"product_id": string,"qty": number,"return_id": string
                  }
                  Update: {
                    "condition"?: string,"disposition"?: string,"id"?: never,"lot_id"?: string | null,"product_id"?: string,"qty"?: number,"return_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_return_items_lot_id_fkey"
      columns: ["lot_id"]
isOneToOne: false
      referencedRelation: "inventory_lots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_return_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_return_items_return_id_fkey"
      columns: ["return_id"]
isOneToOne: false
      referencedRelation: "order_returns"
      referencedColumns: ["id"]
    }
                  ]
                },"order_returns": {
                  Row: {
                    "created_at": string,"handled_by": string,"id": string,"order_id": string,"points_clawed_back": number,"points_refunded": number,"reason": string,"request_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"handled_by": string,"id"?: string,"order_id": string,"points_clawed_back"?: number,"points_refunded"?: number,"reason": string,"request_key": string
                  }
                  Update: {
                    "created_at"?: string,"handled_by"?: string,"id"?: string,"order_id"?: string,"points_clawed_back"?: number,"points_refunded"?: number,"reason"?: string,"request_key"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_returns_handled_by_fkey"
      columns: ["handled_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_returns_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "addon_discount": number,"created_at": string,"discount": number,"expires_at": string | null,"id": string,"invoice_carrier": string | null,"invoice_donation_code": string | null,"invoice_tax_id": string | null,"invoice_type": string,"member_id": string | null,"number": string,"payment_method": string | null,"picked_up_at": string | null,"pickup_due_at": string | null,"pickup_location_id": string | null,"pickup_slot_id": string | null,"pickup_token": string | null,"points_used": number,"preorder_campaign_id": string | null,"preorder_pickup_on": string | null,"promotion_discount": number,"promotion_id": string | null,"promotion_title": string | null,"request_key": string | null,"status": string,"subtotal": number,"terms_accepted_at": string | null,"terms_version": string | null,"total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "addon_discount"?: number,"created_at"?: string,"discount"?: number,"expires_at"?: string | null,"id"?: string,"invoice_carrier"?: string | null,"invoice_donation_code"?: string | null,"invoice_tax_id"?: string | null,"invoice_type"?: string,"member_id"?: string | null,"number": string,"payment_method"?: string | null,"picked_up_at"?: string | null,"pickup_due_at"?: string | null,"pickup_location_id"?: string | null,"pickup_slot_id"?: string | null,"pickup_token"?: string | null,"points_used"?: number,"preorder_campaign_id"?: string | null,"preorder_pickup_on"?: string | null,"promotion_discount"?: number,"promotion_id"?: string | null,"promotion_title"?: string | null,"request_key"?: string | null,"status": string,"subtotal": number,"terms_accepted_at"?: string | null,"terms_version"?: string | null,"total": number
                  }
                  Update: {
                    "addon_discount"?: number,"created_at"?: string,"discount"?: number,"expires_at"?: string | null,"id"?: string,"invoice_carrier"?: string | null,"invoice_donation_code"?: string | null,"invoice_tax_id"?: string | null,"invoice_type"?: string,"member_id"?: string | null,"number"?: string,"payment_method"?: string | null,"picked_up_at"?: string | null,"pickup_due_at"?: string | null,"pickup_location_id"?: string | null,"pickup_slot_id"?: string | null,"pickup_token"?: string | null,"points_used"?: number,"preorder_campaign_id"?: string | null,"preorder_pickup_on"?: string | null,"promotion_discount"?: number,"promotion_id"?: string | null,"promotion_title"?: string | null,"request_key"?: string | null,"status"?: string,"subtotal"?: number,"terms_accepted_at"?: string | null,"terms_version"?: string | null,"total"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_pickup_location_id_fkey"
      columns: ["pickup_location_id"]
isOneToOne: false
      referencedRelation: "locations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_pickup_slot_id_fkey"
      columns: ["pickup_slot_id"]
isOneToOne: false
      referencedRelation: "pickup_slots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_preorder_campaign_id_fkey"
      columns: ["preorder_campaign_id"]
isOneToOne: false
      referencedRelation: "preorder_campaigns"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_promotion_id_fkey"
      columns: ["promotion_id"]
isOneToOne: false
      referencedRelation: "promotions"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount": number,"confirmed_at": string,"confirmed_by": string | null,"method": string,"order_id": string,"reference_no": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"confirmed_at"?: string,"confirmed_by"?: string | null,"method"?: string,"order_id": string,"reference_no": string
                  }
                  Update: {
                    "amount"?: number,"confirmed_at"?: string,"confirmed_by"?: string | null,"method"?: string,"order_id"?: string,"reference_no"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_confirmed_by_fkey"
      columns: ["confirmed_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"pickup_slots": {
                  Row: {
                    "booked": number,"capacity": number,"ends_at": string,"id": string,"location_id": string,"starts_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booked"?: number,"capacity": number,"ends_at": string,"id"?: string,"location_id": string,"starts_at": string
                  }
                  Update: {
                    "booked"?: number,"capacity"?: number,"ends_at"?: string,"id"?: string,"location_id"?: string,"starts_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pickup_slots_location_id_fkey"
      columns: ["location_id"]
isOneToOne: false
      referencedRelation: "locations"
      referencedColumns: ["id"]
    }
                  ]
                },"point_ledger": {
                  Row: {
                    "created_at": string,"delta": number,"expires_at": string | null,"id": string,"kind": string,"member_id": string,"multiplier_pct": number | null,"order_id": string | null,"reason": string,"remaining": number | null,"source_expires_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"delta": number,"expires_at"?: string | null,"id"?: string,"kind"?: string,"member_id": string,"multiplier_pct"?: number | null,"order_id"?: string | null,"reason": string,"remaining"?: number | null,"source_expires_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"delta"?: number,"expires_at"?: string | null,"id"?: string,"kind"?: string,"member_id"?: string,"multiplier_pct"?: number | null,"order_id"?: string | null,"reason"?: string,"remaining"?: number | null,"source_expires_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "point_ledger_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "point_ledger_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"preorder_campaigns": {
                  Row: {
                    "closes_at": string,"created_at": string,"early_until": string | null,"id": string,"is_active": boolean,"opens_at": string,"pickup_from": string,"pickup_to": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "closes_at": string,"created_at"?: string,"early_until"?: string | null,"id"?: string,"is_active"?: boolean,"opens_at": string,"pickup_from": string,"pickup_to": string,"title": string
                  }
                  Update: {
                    "closes_at"?: string,"created_at"?: string,"early_until"?: string | null,"id"?: string,"is_active"?: boolean,"opens_at"?: string,"pickup_from"?: string,"pickup_to"?: string,"title"?: string
                  }
                  Relationships: [
                    
                  ]
                },"preorder_items": {
                  Row: {
                    "campaign_id": string,"early_price": number | null,"product_id": string,"quota": number,"sold": number
                  }
                  ComputedFields: never
                  Insert: {
                    "campaign_id": string,"early_price"?: number | null,"product_id": string,"quota": number,"sold"?: number
                  }
                  Update: {
                    "campaign_id"?: string,"early_price"?: number | null,"product_id"?: string,"quota"?: number,"sold"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "preorder_items_campaign_id_fkey"
      columns: ["campaign_id"]
isOneToOne: false
      referencedRelation: "preorder_campaigns"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "preorder_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_reviews": {
                  Row: {
                    "author_label": string,"body": string,"created_at": string,"hidden_reason": string | null,"id": string,"is_hidden": boolean,"member_id": string,"order_id": string,"product_id": string,"rating": number,"replied_at": string | null,"reply": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_label"?: string,"body"?: string,"created_at"?: string,"hidden_reason"?: string | null,"id"?: string,"is_hidden"?: boolean,"member_id": string,"order_id": string,"product_id": string,"rating": number,"replied_at"?: string | null,"reply"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "author_label"?: string,"body"?: string,"created_at"?: string,"hidden_reason"?: string | null,"id"?: string,"is_hidden"?: boolean,"member_id"?: string,"order_id"?: string,"product_id"?: string,"rating"?: number,"replied_at"?: string | null,"reply"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_reviews_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_reviews_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_reviews_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_stock_settings": {
                  Row: {
                    "product_id": string,"safety_stock": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "product_id": string,"safety_stock"?: number,"updated_at"?: string
                  }
                  Update: {
                    "product_id"?: string,"safety_stock"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_stock_settings_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "additives": (string)[],"allergens": (string)[],"category": string,"created_at": string,"description": string,"diet_type": string,"food_business_reg_no": string,"heating": (string)[],"id": string,"image_url": string | null,"ingredient_origin": string,"ingredients": (string)[],"is_active": boolean,"liability_insurance_no": string,"made_in": string,"maker_address": string,"maker_name": string,"maker_phone": string,"name": string,"net_weight_g": number | null,"nutrition": string,"price": number,"servings": string,"shelf_life_days": number | null,"slug": string,"status": string,"storage": string,"storage_type": string,"tone": string,"product_label_missing": (string)[] | null
                  }
                  ComputedFields: "product_label_missing"
                  Insert: {
                    "additives"?: (string)[],"allergens"?: (string)[],"category"?: string,"created_at"?: string,"description"?: string,"diet_type"?: string,"food_business_reg_no"?: string,"heating"?: (string)[],"id"?: string,"image_url"?: string | null,"ingredient_origin"?: string,"ingredients"?: (string)[],"is_active"?: boolean,"liability_insurance_no"?: string,"made_in"?: string,"maker_address"?: string,"maker_name"?: string,"maker_phone"?: string,"name": string,"net_weight_g"?: number | null,"nutrition"?: string,"price": number,"servings"?: string,"shelf_life_days"?: number | null,"slug": string,"status"?: string,"storage"?: string,"storage_type"?: string,"tone"?: string
                  }
                  Update: {
                    "additives"?: (string)[],"allergens"?: (string)[],"category"?: string,"created_at"?: string,"description"?: string,"diet_type"?: string,"food_business_reg_no"?: string,"heating"?: (string)[],"id"?: string,"image_url"?: string | null,"ingredient_origin"?: string,"ingredients"?: (string)[],"is_active"?: boolean,"liability_insurance_no"?: string,"made_in"?: string,"maker_address"?: string,"maker_name"?: string,"maker_phone"?: string,"name"?: string,"net_weight_g"?: number | null,"nutrition"?: string,"price"?: number,"servings"?: string,"shelf_life_days"?: number | null,"slug"?: string,"status"?: string,"storage"?: string,"storage_type"?: string,"tone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"promotions": {
                  Row: {
                    "category": string | null,"created_at": string,"ends_at": string,"gift_product_id": string | null,"gift_qty": number,"id": string,"is_active": boolean,"kind": string,"starts_at": string,"threshold": number,"title": string,"value": number
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string | null,"created_at"?: string,"ends_at": string,"gift_product_id"?: string | null,"gift_qty"?: number,"id"?: string,"is_active"?: boolean,"kind": string,"starts_at"?: string,"threshold": number,"title": string,"value"?: number
                  }
                  Update: {
                    "category"?: string | null,"created_at"?: string,"ends_at"?: string,"gift_product_id"?: string | null,"gift_qty"?: number,"id"?: string,"is_active"?: boolean,"kind"?: string,"starts_at"?: string,"threshold"?: number,"title"?: string,"value"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "promotions_gift_product_id_fkey"
      columns: ["gift_product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"redemption_tickets": {
                  Row: {
                    "code": string,"created_at": string,"description": string,"ends_at": string,"id": string,"member_id": string,"starts_at": string,"status": string,"title": string,"used_at": string | null,"used_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"description"?: string,"ends_at": string,"id"?: string,"member_id": string,"starts_at"?: string,"status"?: string,"title": string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"description"?: string,"ends_at"?: string,"id"?: string,"member_id"?: string,"starts_at"?: string,"status"?: string,"title"?: string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "redemption_tickets_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "redemption_tickets_used_by_fkey"
      columns: ["used_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"referral_codes": {
                  Row: {
                    "code": string,"created_at": string,"member_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"member_id": string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"member_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "referral_codes_member_id_fkey"
      columns: ["member_id"]
isOneToOne: true
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"referrals": {
                  Row: {
                    "created_at": string,"order_id": string | null,"referee_id": string,"referrer_id": string,"rewarded_at": string | null,"status": string,"voided_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"order_id"?: string | null,"referee_id": string,"referrer_id": string,"rewarded_at"?: string | null,"status"?: string,"voided_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"order_id"?: string | null,"referee_id"?: string,"referrer_id"?: string,"rewarded_at"?: string | null,"status"?: string,"voided_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "referrals_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "referrals_referee_id_fkey"
      columns: ["referee_id"]
isOneToOne: true
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "referrals_referrer_id_fkey"
      columns: ["referrer_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"restock_requests": {
                  Row: {
                    "created_at": string,"member_id": string,"product_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"member_id": string,"product_id": string
                  }
                  Update: {
                    "created_at"?: string,"member_id"?: string,"product_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "restock_requests_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "restock_requests_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_adjustments": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"delta": number,"id": string,"lot_id": string,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"delta": number,"id"?: string,"lot_id": string,"reason": string
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"delta"?: number,"id"?: string,"lot_id"?: string,"reason"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_adjustments_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_adjustments_lot_id_fkey"
      columns: ["lot_id"]
isOneToOne: false
      referencedRelation: "inventory_lots"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_alerts": {
                  Row: {
                    "created_at": string,"expires_on": string | null,"id": string,"kind": string,"level": string,"lot_id": string | null,"lot_key": string,"product_id": string,"qty": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_on"?: string | null,"id"?: string,"kind": string,"level": string,"lot_id"?: string | null,"lot_key"?: string,"product_id": string,"qty": number
                  }
                  Update: {
                    "created_at"?: string,"expires_on"?: string | null,"id"?: string,"kind"?: string,"level"?: string,"lot_id"?: string | null,"lot_key"?: string,"product_id"?: string,"qty"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_alerts_lot_id_fkey"
      columns: ["lot_id"]
isOneToOne: false
      referencedRelation: "inventory_lots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_alerts_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_disposals": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"id": string,"lot_id": string | null,"order_id": string,"product_id": string,"qty": number,"reason": string,"return_id": string | null,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"id"?: string,"lot_id"?: string | null,"order_id": string,"product_id": string,"qty": number,"reason": string,"return_id"?: string | null,"source": string
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"id"?: string,"lot_id"?: string | null,"order_id"?: string,"product_id"?: string,"qty"?: number,"reason"?: string,"return_id"?: string | null,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_disposals_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_disposals_lot_id_fkey"
      columns: ["lot_id"]
isOneToOne: false
      referencedRelation: "inventory_lots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_disposals_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_disposals_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_disposals_return_id_fkey"
      columns: ["return_id"]
isOneToOne: false
      referencedRelation: "order_returns"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_reservations": {
                  Row: {
                    "id": number,"lot_id": string,"order_id": string,"qty": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"lot_id": string,"order_id": string,"qty": number
                  }
                  Update: {
                    "id"?: never,"lot_id"?: string,"order_id"?: string,"qty"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_reservations_lot_id_fkey"
      columns: ["lot_id"]
isOneToOne: false
      referencedRelation: "inventory_lots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_reservations_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"trace_records": {
                  Row: {
                    "allergens": (string)[],"created_at": string,"document_name": string,"document_path": string,"document_type": string,"id": string,"lot_no": string,"origin": string,"product_id": string,"published": boolean,"published_at": string | null,"received_on": string,"supplier": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allergens"?: (string)[],"created_at"?: string,"document_name": string,"document_path": string,"document_type": string,"id"?: string,"lot_no": string,"origin": string,"product_id": string,"published"?: boolean,"published_at"?: string | null,"received_on": string,"supplier": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "allergens"?: (string)[],"created_at"?: string,"document_name"?: string,"document_path"?: string,"document_type"?: string,"id"?: string,"lot_no"?: string,"origin"?: string,"product_id"?: string,"published"?: boolean,"published_at"?: string | null,"received_on"?: string,"supplier"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "trace_records_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trace_records_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "_add_points":
{ Args: { "p_delta": number,"p_expires_at"?: string,"p_kind"?: string,"p_member": string,"p_order": string,"p_reason": string }; Returns: undefined
                           },
"_allocate_inventory":
{ Args: { "p_location": string,"p_product": string,"p_quantity": number }; Returns: {
              "lot_id": string,"qty": number
            }[]
                           },
"_apply_return_item":
{ Args: { "p_condition": string,"p_disposition": string,"p_lot": string,"p_order": Omit<Database["public"]['Tables']["orders"]['Row'], Database["public"]['Tables']["orders"]['ComputedFields']>,"p_product": string,"p_qty": number,"p_reason": string,"p_return": string }; Returns: undefined
                           },
"_audit":
{ Args: { "p_action": string,"p_actor": string,"p_after": string,"p_amount": number,"p_before": string,"p_label": string,"p_target_id": string,"p_target_type": string }; Returns: undefined
                           },
"_best_promotion":
{ Args: { "p_items": Json,"p_location": string,"p_need": Json,"p_now": string }; Returns: {
              "discount": number,"gift_product_id": string,"gift_qty": number,"promotion_id": string,"title": string
            }[]
                           },
"_compute_order_quote":
{ Args: { "p_member_points": number,"p_subtotal": number,"p_use_points": boolean }; Returns: {
              "points_used": number,"total": number
            }[]
                           },
"_coupon_discount":
{ Args: { "p_eligible": number,"p_kind": string,"p_max": number,"p_value": number }; Returns: number
                           },
"_deduct_order_reservations":
{ Args: { "p_order_id": string }; Returns: undefined
                           },
"_expire_member_points":
{ Args: { "p_member": string,"p_now"?: string }; Returns: number
                           },
"_free_at":
{ Args: { "p_location": string,"p_product": string }; Returns: number
                           },
"_fulfill_paid_order":
{ Args: { "p_order_id": string }; Returns: undefined
                           },
"_gift_supply":
{ Args: { "p_product": string }; Returns: number
                           },
"_grant_birthday_gift":
{ Args: { "p_member": string,"p_now"?: string }; Returns: boolean
                           },
"_hold_preorder_stock":
{ Args: { "p_order_id": string }; Returns: string
                           },
"_inventory_lot_availability":
{ Args: { "p_location": string,"p_product": string }; Returns: {
              "expires_on": string,"free": number,"location_id": string,"lot_id": string,"product_id": string
            }[]
                           },
"_member_current_tier":
{ Args: { "p_member": string }; Returns: string
                           },
"_member_tier_for":
{ Args: { "p_spend": number }; Returns: string
                           },
"_member_tier_rule":
{ Args: { "p_tier": string }; Returns: {
              "label": string,"min_spend": number,"multiplier_pct": number,"tier": string
            }[]
                           },
"_member_tier_spend":
{ Args: { "p_member": string,"p_now": string }; Returns: number
                           },
"_money_share":
{ Args: { "p_subtotal": number,"p_total": number,"p_value": number }; Returns: number
                           },
"_multiplier_text":
{ Args: { "p_pct": number }; Returns: string
                           },
"_new_ticket_code":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_next_order_number":
{ Args: { "p_prefix"?: string }; Returns: string
                           },
"_order_invoice":
{ Args: { "p_invoice": Json }; Returns: {
              "carrier": string,"donation_code": string,"error": string,"invoice_type": string,"tax_id": string
            }[]
                           },
"_order_points_earned":
{ Args: { "p_order": string }; Returns: number
                           },
"_other_active_admins":
{ Args: { "p_member": string }; Returns: number
                           },
"_pickup_due_from":
{ Args: { "p_from": string }; Returns: string
                           },
"_pickup_location":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_points_earned_for":
{ Args: { "p_amount": number }; Returns: number
                           },
"_preorder_shortage":
{ Args: { "p_order_id": string }; Returns: string
                           },
"_preorder_units":
{ Args: { "p_order_id": string }; Returns: {
              "product_id": string,"qty": number
            }[]
                           },
"_preorders_due":
{ Args: Record<PropertyKey, never>; Returns: {
              "location_id": string,"product_id": string,"qty": number
            }[]
                           },
"_recall_json":
{ Args: { "r": Omit<Database["public"]['Tables']["lot_recalls"]['Row'], Database["public"]['Tables']["lot_recalls"]['ComputedFields']> }; Returns: Json
                           },
"_recall_orders":
{ Args: { "p_key": string }; Returns: {
              "masked_phone": string,"member_id": string,"member_name": string,"order_id": string,"order_number": string,"product_name": string,"qty": number
            }[]
                           },
"_referral_code_for":
{ Args: { "p_member": string }; Returns: string
                           },
"_refresh_member_tier":
{ Args: { "p_member": string,"p_now"?: string,"p_reason": string }; Returns: boolean
                           },
"_refund_order_points":
{ Args: { "p_order": string,"p_points": number,"p_reason": string }; Returns: undefined
                           },
"_release_coupon":
{ Args: { "p_order": string }; Returns: undefined
                           },
"_release_slot":
{ Args: { "p_order": string }; Returns: undefined
                           },
"_return_disposition_allowed":
{ Args: { "p_condition": string,"p_disposition": string,"p_storage_type": string }; Returns: boolean
                           },
"_review_author_label":
{ Args: { "p_name": string }; Returns: string
                           },
"_slot_bookable":
{ Args: { "p_now": string,"p_starts_at": string }; Returns: boolean
                           },
"_stock_alerts":
{ Args: { "p_now": string }; Returns: {
              "days_left": number,"expires_on": string,"kind": string,"level": string,"location_id": string,"lot_id": string,"lot_no": string,"product_id": string,"product_name": string,"qty": number,"safety_stock": number
            }[]
                           },
"_tax_id_valid":
{ Args: { "p_id": string }; Returns: boolean
                           },
"adjust_stock":
{ Args: { "p_delta": number,"p_lot": string,"p_reason": string }; Returns: Json
                           },
"admin_add_staff":
{ Args: { "p_phone": string,"p_role": string }; Returns: Json
                           },
"admin_set_staff_disabled":
{ Args: { "p_disabled": boolean,"p_member": string }; Returns: Json
                           },
"admin_set_staff_role":
{ Args: { "p_member": string,"p_role": string }; Returns: Json
                           },
"apply_referral_code":
{ Args: { "p_code": string }; Returns: Json
                           },
"bind_member_line":
{ Args: { "p_line_user_id": string,"p_member": string }; Returns: Json
                           },
"cancel_order":
{ Args: { "p_order": string }; Returns: Json
                           },
"claim_notification_deliveries":
{ Args: { "p_limit"?: number,"p_now"?: string }; Returns: {
              "attempts": number,"id": string,"kind": string,"line_user_id": string,"order_id": string,"order_number": string,"product_slug": string
            }[]
                           },
"confirm_payment":
{ Args: { "p_amount": number,"p_order": string }; Returns: Json
                           },
"current_role_name":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"ensure_pickup_slots":
{ Args: { "p_days"?: number,"p_now"?: string }; Returns: number
                           },
"expire_points":
{ Args: { "p_now"?: string }; Returns: number
                           },
"grant_birthday_gifts":
{ Args: { "p_now"?: string }; Returns: number
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"issue_coupon":
{ Args: { "p_coupon": Json,"p_phone"?: string }; Returns: Json
                           },
"issue_ticket":
{ Args: { "p": Json,"p_phone"?: string }; Returns: Json
                           },
"list_my_favorites":
{ Args: Record<PropertyKey, never>; Returns: {
              "favorited_at": string,"product": Json
            }[]
                           },
"log_chat_turn":
{ Args: { "p_answer": string,"p_intent": string,"p_latency_ms": number,"p_member": string,"p_needs_followup": boolean,"p_question": string,"p_session": string,"p_tier": number }; Returns: string
                           },
"lot_recall_preview":
{ Args: { "p_lot_no": string }; Returns: Json
                           },
"mark_chat_followed_up":
{ Args: { "p_turn": string }; Returns: boolean
                           },
"mark_refund_paid":
{ Args: { "p_refund": string }; Returns: Json
                           },
"moderate_review":
{ Args: { "p_hidden": boolean,"p_id": string,"p_reason"?: string,"p_reply"?: string }; Returns: Json
                           },
"my_referral_code":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"notify_restocked":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"place_order":
{ Args: { "p_lines": Json,"p_options"?: Json,"p_use_points": boolean }; Returns: Json
                           },
"place_order_once":
{ Args: { "p_lines": Json,"p_options"?: Json,"p_request_key": string,"p_use_points": boolean }; Returns: Json
                           },
"place_preorder":
{ Args: { "p_campaign": string,"p_lines": Json,"p_options"?: Json,"p_pickup_on": string }; Returns: Json
                           },
"process_pickup_deadlines":
{ Args: { "p_now"?: string }; Returns: Json
                           },
"product_availability":
{ Args: Record<PropertyKey, never>; Returns: {
              "available": number,"location_id": string,"product_id": string
            }[]
                           },
"product_label_missing":
{ Args: { "p": Omit<Database["public"]['Tables']["products"]['Row'], Database["public"]['Tables']["products"]['ComputedFields']> }; Returns: (string)[]
                           },
"raise_stock_alerts":
{ Args: { "p_now"?: string }; Returns: number
                           },
"recall_lot":
{ Args: { "p_lot_no": string,"p_reason": string }; Returns: Json
                           },
"record_notification_delivery":
{ Args: { "p_error"?: string,"p_id": string,"p_now"?: string,"p_status": string }; Returns: string
                           },
"record_terms_consent":
{ Args: { "p_order": string,"p_version": string }; Returns: boolean
                           },
"redeem_pickup":
{ Args: { "p_commit"?: boolean,"p_location": string,"p_token": string }; Returns: Json
                           },
"redeem_ticket":
{ Args: { "p_code": string,"p_commit"?: boolean }; Returns: Json
                           },
"refresh_member_tiers":
{ Args: { "p_now"?: string }; Returns: number
                           },
"register_return":
{ Args: { "p_lines": Json,"p_order": string,"p_reason": string,"p_request_key": string }; Returns: Json
                           },
"release_expired":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"remind_expiring_points":
{ Args: { "p_now"?: string }; Returns: number
                           },
"reschedule_pickup":
{ Args: { "p_order": string,"p_slot": string }; Returns: Json
                           },
"retry_notification_delivery":
{ Args: { "p_id": string }; Returns: Json
                           },
"review_audit_entry":
{ Args: { "p_id": string }; Returns: Json
                           },
"save_addon_offer":
{ Args: { "p_active": boolean,"p_max": number,"p_price": number,"p_slug": string }; Returns: Json
                           },
"save_preorder_campaign":
{ Args: { "p": Json }; Returns: Json
                           },
"save_promotion":
{ Args: { "p": Json }; Returns: Json
                           },
"save_trace_record":
{ Args: { "p": Json }; Returns: Json
                           },
"set_gift_request_status":
{ Args: { "p_number": string,"p_status": string }; Returns: Json
                           },
"set_my_birthday":
{ Args: { "p_day": number,"p_month": number }; Returns: Json
                           },
"set_safety_stock":
{ Args: { "p_qty": number,"p_slug": string }; Returns: Json
                           },
"stock_alert_snapshot":
{ Args: { "p_now"?: string }; Returns: {
              "days_left": number,"expires_on": string,"kind": string,"level": string,"location_id": string,"lot_id": string,"lot_no": string,"product_id": string,"product_name": string,"qty": number,"safety_stock": number
            }[]
                           },
"submit_gift_request":
{ Args: { "p": Json }; Returns: Json
                           },
"submit_review":
{ Args: { "p_body": string,"p_order": string,"p_product": string,"p_rating": number }; Returns: Json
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
