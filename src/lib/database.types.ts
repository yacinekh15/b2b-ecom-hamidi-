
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
            "app_settings": {
                  Row: {
                    "company_address": string | null,"company_legal": string | null,"company_name": string | null,"company_phone": string | null,"id": boolean,"logo_path": string | null,"min_order_amount": number,"receipt_footer": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_address"?: string | null,"company_legal"?: string | null,"company_name"?: string | null,"company_phone"?: string | null,"id"?: boolean,"logo_path"?: string | null,"min_order_amount"?: number,"receipt_footer"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "company_address"?: string | null,"company_legal"?: string | null,"company_name"?: string | null,"company_phone"?: string | null,"id"?: boolean,"logo_path"?: string | null,"min_order_amount"?: number,"receipt_footer"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"categories": {
                  Row: {
                    "id": number,"is_active": boolean,"name_ar": string,"name_fr": string,"parent_id": number | null,"position": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"is_active"?: boolean,"name_ar": string,"name_fr": string,"parent_id"?: number | null,"position"?: number
                  }
                  Update: {
                    "id"?: never,"is_active"?: boolean,"name_ar"?: string,"name_fr"?: string,"parent_id"?: number | null,"position"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    }
                  ]
                },"client_prices": {
                  Row: {
                    "client_id": string,"packaging_id": number,"price": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"packaging_id": number,"price": number,"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"packaging_id"?: number,"price"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_prices_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_prices_packaging_id_fkey"
      columns: ["packaging_id"]
isOneToOne: false
      referencedRelation: "product_packagings"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "created_at": string,"data": NonNullable<Json>,"id": number,"kind": string,"order_id": number | null,"read_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"data"?: NonNullable<Json>,"id"?: never,"kind": string,"order_id"?: number | null,"read_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"data"?: NonNullable<Json>,"id"?: never,"kind"?: string,"order_id"?: number | null,"read_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"order_history": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"id": number,"new_status": Database["public"]['Enums']["order_status"],"old_status": Database["public"]['Enums']["order_status"] | null,"order_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"id"?: never,"new_status": Database["public"]['Enums']["order_status"],"old_status"?: Database["public"]['Enums']["order_status"] | null,"order_id": number
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"id"?: never,"new_status"?: Database["public"]['Enums']["order_status"],"old_status"?: Database["public"]['Enums']["order_status"] | null,"order_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_history_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "id": number,"line_total": number | null,"order_id": number,"pack_label": string,"packaging_id": number,"product_id": number,"qty": number,"unit_price": number,"units_per_pack": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"line_total"?: never,"order_id": number,"pack_label": string,"packaging_id": number,"product_id": number,"qty": number,"unit_price": number,"units_per_pack": number
                  }
                  Update: {
                    "id"?: never,"line_total"?: never,"order_id"?: number,"pack_label"?: string,"packaging_id"?: number,"product_id"?: number,"qty"?: number,"unit_price"?: number,"units_per_pack"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_packaging_id_fkey"
      columns: ["packaging_id"]
isOneToOne: false
      referencedRelation: "product_packagings"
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
                    "client_id": string,"created_at": string,"delivery_address": string | null,"delivery_date": string | null,"id": number,"note": string | null,"order_number": string | null,"status": Database["public"]['Enums']["order_status"],"total": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"delivery_address"?: string | null,"delivery_date"?: string | null,"id"?: never,"note"?: string | null,"order_number"?: never,"status"?: Database["public"]['Enums']["order_status"],"total"?: number,"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"delivery_address"?: string | null,"delivery_date"?: string | null,"id"?: never,"note"?: string | null,"order_number"?: never,"status"?: Database["public"]['Enums']["order_status"],"total"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"packaging_prices": {
                  Row: {
                    "packaging_id": number,"updated_at": string,"wholesale_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "packaging_id": number,"updated_at"?: string,"wholesale_price": number
                  }
                  Update: {
                    "packaging_id"?: number,"updated_at"?: string,"wholesale_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "packaging_prices_packaging_id_fkey"
      columns: ["packaging_id"]
isOneToOne: true
      referencedRelation: "product_packagings"
      referencedColumns: ["id"]
    }
                  ]
                },"permissions": {
                  Row: {
                    "description_ar": string,"description_fr": string,"key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "description_ar": string,"description_fr": string,"key": string
                  }
                  Update: {
                    "description_ar"?: string,"description_fr"?: string,"key"?: string
                  }
                  Relationships: [
                    
                  ]
                },"price_history": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"client_id": string | null,"id": number,"new_price": number | null,"old_price": number | null,"packaging_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"client_id"?: string | null,"id"?: never,"new_price"?: number | null,"old_price"?: number | null,"packaging_id": number
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"client_id"?: string | null,"id"?: never,"new_price"?: number | null,"old_price"?: number | null,"packaging_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "price_history_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "price_history_packaging_id_fkey"
      columns: ["packaging_id"]
isOneToOne: false
      referencedRelation: "product_packagings"
      referencedColumns: ["id"]
    }
                  ]
                },"product_images": {
                  Row: {
                    "id": number,"original_name": string | null,"position": number,"product_id": number,"storage_path": string,"thumb_path": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"original_name"?: string | null,"position"?: number,"product_id": number,"storage_path": string,"thumb_path"?: string | null
                  }
                  Update: {
                    "id"?: never,"original_name"?: string | null,"position"?: number,"product_id"?: number,"storage_path"?: string,"thumb_path"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_images_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_packagings": {
                  Row: {
                    "id": number,"in_stock": boolean,"is_active": boolean,"label_ar": string,"label_fr": string,"position": number,"product_id": number,"units_per_pack": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"in_stock"?: boolean,"is_active"?: boolean,"label_ar": string,"label_fr": string,"position"?: number,"product_id": number,"units_per_pack": number
                  }
                  Update: {
                    "id"?: never,"in_stock"?: boolean,"is_active"?: boolean,"label_ar"?: string,"label_fr"?: string,"position"?: number,"product_id"?: number,"units_per_pack"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_packagings_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "base_unit_ar": string,"base_unit_fr": string,"category_id": number | null,"created_at": string,"description_ar": string | null,"description_fr": string | null,"id": number,"is_active": boolean,"name_ar": string,"name_fr": string,"search_text": string,"sku": string | null,"unit": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "base_unit_ar"?: string,"base_unit_fr"?: string,"category_id"?: number | null,"created_at"?: string,"description_ar"?: string | null,"description_fr"?: string | null,"id"?: never,"is_active"?: boolean,"name_ar": string,"name_fr": string,"search_text"?: string,"sku"?: string | null,"unit"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "base_unit_ar"?: string,"base_unit_fr"?: string,"category_id"?: number | null,"created_at"?: string,"description_ar"?: string | null,"description_fr"?: string | null,"id"?: never,"is_active"?: boolean,"name_ar"?: string,"name_fr"?: string,"search_text"?: string,"sku"?: string | null,"unit"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "products_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "address": string | null,"company_name": string | null,"created_at": string,"created_by": string | null,"discount_percent": number,"full_name": string | null,"id": string,"is_active": boolean,"must_change_password": boolean,"phone": string | null,"preferred_lang": string,"role": Database["public"]['Enums']["app_role"],"username": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"company_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"discount_percent"?: number,"full_name"?: string | null,"id": string,"is_active"?: boolean,"must_change_password"?: boolean,"phone"?: string | null,"preferred_lang"?: string,"role"?: Database["public"]['Enums']["app_role"],"username": string
                  }
                  Update: {
                    "address"?: string | null,"company_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"discount_percent"?: number,"full_name"?: string | null,"id"?: string,"is_active"?: boolean,"must_change_password"?: boolean,"phone"?: string | null,"preferred_lang"?: string,"role"?: Database["public"]['Enums']["app_role"],"username"?: string
                  }
                  Relationships: [
                    
                  ]
                },"role_permissions": {
                  Row: {
                    "allowed": boolean,"permission_key": string,"role": Database["public"]['Enums']["app_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "allowed"?: boolean,"permission_key": string,"role": Database["public"]['Enums']["app_role"]
                  }
                  Update: {
                    "allowed"?: boolean,"permission_key"?: string,"role"?: Database["public"]['Enums']["app_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "role_permissions_permission_key_fkey"
      columns: ["permission_key"]
isOneToOne: false
      referencedRelation: "permissions"
      referencedColumns: ["key"]
    }
                  ]
                },"user_permission_overrides": {
                  Row: {
                    "allowed": boolean,"permission_key": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allowed": boolean,"permission_key": string,"user_id": string
                  }
                  Update: {
                    "allowed"?: boolean,"permission_key"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_permission_overrides_permission_key_fkey"
      columns: ["permission_key"]
isOneToOne: false
      referencedRelation: "permissions"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "user_permission_overrides_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "client_prices_for":
{ Args: { "p_client": string }; Returns: {
              "base_price": number,"packaging_id": number,"price": number
            }[]
                           },
"dashboard_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"effective_price":
{ Args: { "p_client": string,"p_packaging": number }; Returns: number
                           },
"has_permission":
{ Args: { "p_key": string }; Returns: boolean
                           },
"import_products":
{ Args: { "p_dry_run"?: boolean,"p_hide_missing_formats"?: boolean,"p_rows": Json }; Returns: Json
                           },
"is_super_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"my_permissions":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"my_prices":
{ Args: Record<PropertyKey, never>; Returns: {
              "base_price": number,"packaging_id": number,"price": number
            }[]
                           },
"normalize_search":
{ Args: { "p": string }; Returns: string
                           },
"password_changed":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"place_order":
{ Args: { "p_client"?: string,"p_delivery_address"?: string,"p_delivery_date"?: string,"p_items": Json,"p_note"?: string }; Returns: number
                           },
"products_without_photo_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"reorder_items":
{ Args: { "p_order": number }; Returns: {
              "available": boolean,"packaging_id": number,"qty": number,"reason": string
            }[]
                           },
"replace_order_items":
{ Args: { "p_items": Json,"p_order": number }; Returns: undefined
                           },
"save_product":
{ Args: { "p_formats": Json,"p_product": Json }; Returns: number
                           },
"search_products":
{ Args: { "p_limit"?: number,"p_query": string }; Returns: {
              "product_id": number,"score": number
            }[]
                           },
"set_client_discount":
{ Args: { "p_client": string,"p_percent": number }; Returns: undefined
                           },
"user_has_permission":
{ Args: { "p_key": string,"p_user": string }; Returns: boolean
                           }
          }
          Enums: {
            "app_role": "super_admin"|"worker"|"client","order_status": "pending"|"confirmed"|"preparing"|"ready"|"delivered"|"cancelled"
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
            "app_role": ["super_admin", "worker", "client"],"order_status": ["pending", "confirmed", "preparing", "ready", "delivered", "cancelled"]
          }
        }
} as const
