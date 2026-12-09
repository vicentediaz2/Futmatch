import { path as home } from './inicio'
import { path as matches } from './partidos'
import { path as explore } from './explorar'
import { path as profile } from './perfil'
import { path as players } from './jugadores'
import { path as createMatch } from './crear-partido'

export const ROUTES = {
  home,
  matches,
  explore,
  profile,
  players,
  createMatch,
} as const

export type TabRoute = typeof ROUTES.home | typeof ROUTES.matches | typeof ROUTES.explore | typeof ROUTES.players
