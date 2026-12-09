import { createClient } from '@supabase/supabase-js'

const BACKUP_URL = 'https://codlmqoqpxlvdoytymye.supabase.co'
const BACKUP_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNvZGxtcW9xcHhsdmRveXR5bXllIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI3ODMwMjEsImV4cCI6MjEwODM1OTAyMX0.oiNnYOOu85Guww3EbLDrOmaZwr1jkM3c1txsyBSv7v4'

let supabaseUrl = import.meta.env.VITE_SUPABASE_URL || BACKUP_URL
let supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || BACKUP_KEY

if (supabaseUrl.includes('dummy') || !supabaseUrl.startsWith('http')) {
  supabaseUrl = BACKUP_URL
  supabaseAnonKey = BACKUP_KEY
}

console.log('[Supabase Client Activo en]:', supabaseUrl)

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
