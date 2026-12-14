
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
            "events": {
                  Row: {
                    "couple_name": string,"created_at": string,"discount_amount": number,"event_date": string,"featured_slugs": (string)[],"id": string,"valid_until": string,"venue": string
                  }
                  ComputedFields: never
                  Insert: {
                    "couple_name": string,"created_at"?: string,"discount_amount"?: number,"event_date": string,"featured_slugs"?: (string)[],"id": string,"valid_until": string,"venue": string
                  }
                  Update: {
                    "couple_name"?: string,"created_at"?: string,"discount_amount"?: number,"event_date"?: string,"featured_slugs"?: (string)[],"id"?: string,"valid_until"?: string,"venue"?: string
                  }
                  Relationships: [
                    
                  ]
                },"inventory_lots": {
                  Row: {
                    "expires_on": string,"id": string,"inspected_on": string | null,"location_id": string,"lot_no": string,"origin": string,"product_id": string,"qty": number,"supplier": string
                  }
                  ComputedFields: never
                  Insert: {
                    "expires_on": string,"id"?: string,"inspected_on"?: string | null,"location_id": string,"lot_no": string,"origin"?: string,"product_id": string,"qty": number,"supplier"?: string
                  }
                  Update: {
                    "expires_on"?: string,"id"?: string,"inspected_on"?: string | null,"location_id"?: string,"lot_no"?: string,"origin"?: string,"product_id"?: string,"qty"?: number,"supplier"?: string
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
                },"members": {
                  Row: {
                    "created_at": string,"display_name": string,"id": string,"line_user_id": string | null,"phone": string | null,"points": number,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name"?: string,"id": string,"line_user_id"?: string | null,"phone"?: string | null,"points"?: number,"role"?: string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"id"?: string,"line_user_id"?: string | null,"phone"?: string | null,"points"?: number,"role"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "channel_status": string,"created_at": string,"id": string,"kind": string,"link_path": string | null,"member_id": string,"message": string,"order_id": string | null,"read_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "channel_status"?: string,"created_at"?: string,"id"?: string,"kind": string,"link_path"?: string | null,"member_id": string,"message"?: string,"order_id"?: string | null,"read_at"?: string | null
                  }
                  Update: {
                    "channel_status"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"link_path"?: string | null,"member_id"?: string,"message"?: string,"order_id"?: string | null,"read_at"?: string | null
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
    }
                  ]
                },"order_items": {
                  Row: {
                    "name": string,"order_id": string,"product_id": string,"qty": number,"unit_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "name": string,"order_id": string,"product_id": string,"qty": number,"unit_price": number
                  }
                  Update: {
                    "name"?: string,"order_id"?: string,"product_id"?: string,"qty"?: number,"unit_price"?: number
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
                },"orders": {
                  Row: {
                    "bound_lot_no": string | null,"channel": string,"created_at": string,"discount": number,"event_id": string | null,"expires_at": string | null,"fulfillment": string,"id": string,"member_id": string | null,"number": string,"payment_method": string | null,"picked_up_at": string | null,"pickup_location_id": string | null,"pickup_slot_id": string | null,"pickup_slot_label": string | null,"pickup_token": string | null,"points_used": number,"shipping_address": Json | null,"shipping_fee": number,"status": string,"subtotal": number,"temperature_checked": boolean,"total": number,"transfer_confirmed_at": string | null,"transfer_confirmed_by": string | null,"transfer_note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bound_lot_no"?: string | null,"channel": string,"created_at"?: string,"discount"?: number,"event_id"?: string | null,"expires_at"?: string | null,"fulfillment": string,"id"?: string,"member_id"?: string | null,"number": string,"payment_method"?: string | null,"picked_up_at"?: string | null,"pickup_location_id"?: string | null,"pickup_slot_id"?: string | null,"pickup_slot_label"?: string | null,"pickup_token"?: string | null,"points_used"?: number,"shipping_address"?: Json | null,"shipping_fee"?: number,"status": string,"subtotal": number,"temperature_checked"?: boolean,"total": number,"transfer_confirmed_at"?: string | null,"transfer_confirmed_by"?: string | null,"transfer_note"?: string | null
                  }
                  Update: {
                    "bound_lot_no"?: string | null,"channel"?: string,"created_at"?: string,"discount"?: number,"event_id"?: string | null,"expires_at"?: string | null,"fulfillment"?: string,"id"?: string,"member_id"?: string | null,"number"?: string,"payment_method"?: string | null,"picked_up_at"?: string | null,"pickup_location_id"?: string | null,"pickup_slot_id"?: string | null,"pickup_slot_label"?: string | null,"pickup_token"?: string | null,"points_used"?: number,"shipping_address"?: Json | null,"shipping_fee"?: number,"status"?: string,"subtotal"?: number,"temperature_checked"?: boolean,"total"?: number,"transfer_confirmed_at"?: string | null,"transfer_confirmed_by"?: string | null,"transfer_note"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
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
      foreignKeyName: "orders_transfer_confirmed_by_fkey"
      columns: ["transfer_confirmed_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "merchant_trade_no": string,"order_id": string,"raw": NonNullable<Json>,"received_at": string,"rtn_code": string,"trade_amount": number
                  }
                  ComputedFields: never
                  Insert: {
                    "merchant_trade_no": string,"order_id": string,"raw"?: NonNullable<Json>,"received_at"?: string,"rtn_code": string,"trade_amount": number
                  }
                  Update: {
                    "merchant_trade_no"?: string,"order_id"?: string,"raw"?: NonNullable<Json>,"received_at"?: string,"rtn_code"?: string,"trade_amount"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"pickup_slots": {
                  Row: {
                    "capacity": number,"id": string,"is_open": boolean,"label": string,"location_id": string,"reserved": number,"slot_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "capacity": number,"id": string,"is_open"?: boolean,"label": string,"location_id": string,"reserved"?: number,"slot_date": string
                  }
                  Update: {
                    "capacity"?: number,"id"?: string,"is_open"?: boolean,"label"?: string,"location_id"?: string,"reserved"?: number,"slot_date"?: string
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
                    "created_at": string,"delta": number,"id": string,"member_id": string,"order_id": string | null,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"delta": number,"id"?: string,"member_id": string,"order_id"?: string | null,"reason": string
                  }
                  Update: {
                    "created_at"?: string,"delta"?: number,"id"?: string,"member_id"?: string,"order_id"?: string | null,"reason"?: string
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
                },"product_reviews": {
                  Row: {
                    "author_name": string,"comment": string,"created_at": string,"event_id": string | null,"id": string,"member_id": string,"order_id": string,"product_id": string,"rating": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_name": string,"comment": string,"created_at"?: string,"event_id"?: string | null,"id"?: string,"member_id": string,"order_id": string,"product_id": string,"rating": number,"updated_at"?: string
                  }
                  Update: {
                    "author_name"?: string,"comment"?: string,"created_at"?: string,"event_id"?: string | null,"id"?: string,"member_id"?: string,"order_id"?: string,"product_id"?: string,"rating"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_reviews_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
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
                },"products": {
                  Row: {
                    "allergens": (string)[],"category": string,"created_at": string,"description": string,"heating": (string)[],"id": string,"image_url": string | null,"ingredients": (string)[],"is_active": boolean,"name": string,"net_weight_g": number | null,"price": number,"servings": string,"shelf_life_days": number | null,"slug": string,"status": string,"storage": string,"tone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allergens"?: (string)[],"category"?: string,"created_at"?: string,"description"?: string,"heating"?: (string)[],"id"?: string,"image_url"?: string | null,"ingredients"?: (string)[],"is_active"?: boolean,"name": string,"net_weight_g"?: number | null,"price": number,"servings"?: string,"shelf_life_days"?: number | null,"slug": string,"status"?: string,"storage"?: string,"tone"?: string
                  }
                  Update: {
                    "allergens"?: (string)[],"category"?: string,"created_at"?: string,"description"?: string,"heating"?: (string)[],"id"?: string,"image_url"?: string | null,"ingredients"?: (string)[],"is_active"?: boolean,"name"?: string,"net_weight_g"?: number | null,"price"?: number,"servings"?: string,"shelf_life_days"?: number | null,"slug"?: string,"status"?: string,"storage"?: string,"tone"?: string
                  }
                  Relationships: [
                    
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
                },"vouchers": {
                  Row: {
                    "bound_lot_no": string | null,"code": string,"failure_reason": string | null,"id": string,"issued_at": string,"kind": string,"location_id": string | null,"member_id": string,"order_id": string | null,"rules": string,"slot_label": string,"status": string,"temperature_checked": boolean,"title": string,"used_at": string | null,"used_by": string | null,"valid_until": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bound_lot_no"?: string | null,"code": string,"failure_reason"?: string | null,"id"?: string,"issued_at"?: string,"kind": string,"location_id"?: string | null,"member_id": string,"order_id"?: string | null,"rules"?: string,"slot_label"?: string,"status": string,"temperature_checked"?: boolean,"title": string,"used_at"?: string | null,"used_by"?: string | null,"valid_until": string
                  }
                  Update: {
                    "bound_lot_no"?: string | null,"code"?: string,"failure_reason"?: string | null,"id"?: string,"issued_at"?: string,"kind"?: string,"location_id"?: string | null,"member_id"?: string,"order_id"?: string | null,"rules"?: string,"slot_label"?: string,"status"?: string,"temperature_checked"?: boolean,"title"?: string,"used_at"?: string | null,"used_by"?: string | null,"valid_until"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vouchers_location_id_fkey"
      columns: ["location_id"]
isOneToOne: false
      referencedRelation: "locations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vouchers_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vouchers_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vouchers_used_by_fkey"
      columns: ["used_by"]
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
{ Args: { "p_delta": number,"p_member": string,"p_order": string,"p_reason": string }; Returns: undefined
                           },
"_allocate_inventory":
{ Args: { "p_location": string,"p_product": string,"p_quantity": number }; Returns: {
              "lot_id": string,"qty": number
            }[]
                           },
"_compute_order_quote":
{ Args: { "p_event_discount": number,"p_fulfillment": string,"p_member_points": number,"p_subtotal": number,"p_use_points": boolean }; Returns: {
              "discount": number,"points_used": number,"shipping_fee": number,"total": number
            }[]
                           },
"_deduct_order_reservations":
{ Args: { "p_order_id": string }; Returns: undefined
                           },
"_fulfill_paid_order":
{ Args: { "p_order_id": string }; Returns: undefined
                           },
"_inventory_lot_availability":
{ Args: { "p_location": string,"p_product": string }; Returns: {
              "expires_on": string,"free": number,"location_id": string,"lot_id": string,"product_id": string
            }[]
                           },
"_location_for":
{ Args: { "p_fulfillment": string }; Returns: string
                           },
"_mask_author_name":
{ Args: { "p_name": string }; Returns: string
                           },
"_next_order_number":
{ Args: { "p_prefix"?: string }; Returns: string
                           },
"_normalize_order_lines":
{ Args: { "p_lines": Json }; Returns: {
              "qty": number,"slug": string
            }[]
                           },
"_points_earned_for":
{ Args: { "p_amount": number }; Returns: number
                           },
"adjust_stock":
{ Args: { "p_delta": number,"p_lot": string,"p_reason": string }; Returns: Json
                           },
"advance_order":
{ Args: { "p_order": string,"p_to": string }; Returns: Json
                           },
"cancel_order":
{ Args: { "p_order": string }; Returns: Json
                           },
"commit_payment":
{ Args: { "p_amount": number,"p_raw": Json,"p_trade_no": string }; Returns: Json
                           },
"confirm_bank_transfer":
{ Args: { "p_note"?: string,"p_order": string }; Returns: Json
                           },
"create_inventory_lot":
{ Args: { "p_expires_on": string,"p_inspected_on"?: string,"p_location": string,"p_lot_no": string,"p_origin"?: string,"p_product": string,"p_qty": number,"p_supplier"?: string }; Returns: Json
                           },
"current_role_name":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"get_latest_lot_no_for_product":
{ Args: { "p_product": string }; Returns: string
                           },
"get_lot_trace":
{ Args: { "p_lot_no": string }; Returns: Json
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"list_pending_transfers":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"lookup_member_for_pos":
{ Args: { "p_phone": string }; Returns: Json
                           },
"place_order":
{ Args: { "p_address": Json,"p_channel"?: string,"p_event_id": string,"p_fulfillment": string,"p_lines": Json,"p_payment_method": string,"p_pickup_slot_id"?: string,"p_use_points": boolean }; Returns: Json
                           },
"pos_sale":
{ Args: { "p_lines": Json,"p_location": string,"p_member_phone": string,"p_use_points"?: boolean }; Returns: Json
                           },
"product_availability":
{ Args: Record<PropertyKey, never>; Returns: {
              "available": number,"location_id": string,"product_id": string
            }[]
                           },
"redeem_pickup":
{ Args: { "p_commit"?: boolean,"p_location": string,"p_lot_no"?: string,"p_temp_ok"?: boolean,"p_token": string }; Returns: Json
                           },
"refund_order":
{ Args: { "p_order": string }; Returns: Json
                           },
"reissue_order_voucher":
{ Args: { "p_order": string }; Returns: Json
                           },
"release_expired":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"staff_cancel_transfer_order":
{ Args: { "p_note"?: string,"p_order": string }; Returns: Json
                           },
"submit_product_review":
{ Args: { "p_comment": string,"p_order_id": string,"p_product_id": string,"p_rating": number }; Returns: Json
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
