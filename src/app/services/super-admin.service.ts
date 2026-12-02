import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  Boulangerie,
  BoulangerieCreationRequest,
  PdgBilanPeriode,
  PdgBoulangerieResume,
  ProlongerAbonnementRequest,
  Role,
  SuperAdminPlateforme,
  Utilisateur,
} from '../models/utilisateur.model';
import { API_URL } from './api.config';

export const STORAGE_PDG_RESEAU_KEY = 'mybread_pdg_reseau_boulangeries_v1';

export function extraireIdsBoulangeriesPdg(u?: Utilisateur | null): number[] {
  if (!u) return [];
  const ids = new Set<number>();
  if (u.boulangerieId) ids.add(u.boulangerieId);
  const meta = `${u.poste ?? ''} ${u.quartier ?? ''}`;
  const match = /\[BOULANGERIES:([0-9,\s]+)\]/.exec(meta);
  if (match && match[1]) {
    for (const part of match[1].split(',')) {
      const n = Number(part.trim());
      if (n > 0) ids.add(n);
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_PDG_RESEAU_KEY);
    if (raw) {
      const map = JSON.parse(raw) as Record<string, number[]>;
      const saved = map[String(u.id)] || map[u.telephone];
      if (Array.isArray(saved)) {
        saved.forEach((id) => ids.add(Number(id)));
      }
    }
  } catch {}
  return Array.from(ids);
}

export function sauvegarderIdsBoulangeriesPdgLocal(cleUtilisateur: string | number, ids: number[]): void {
  try {
    const raw = localStorage.getItem(STORAGE_PDG_RESEAU_KEY);
    const map: Record<string, number[]> = raw ? JSON.parse(raw) : {};
    map[String(cleUtilisateur)] = ids;
    localStorage.setItem(STORAGE_PDG_RESEAU_KEY, JSON.stringify(map));
  } catch {}
}

export function extraireRacineEnseigne(nom?: string | null): string {
  if (!nom) return '';
  return nom
    .toLowerCase()
    .replace(/\s*[-#n°]*\s*\d+.*$/i, '')
    .trim();
}

@Injectable({ providedIn: 'root' })
export class SuperAdminService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/super-admin`;

  obtenirVuePlateforme() {
    return this.http.get<SuperAdminPlateforme>(`${this.url}/plateforme`);
  }

  // --- Gestion des Boulangeries Multi-Tenant & Abonnements SaaS ---
  listerBoulangeries() {
    return this.http.get<Boulangerie[]>(`${this.url}/boulangeries`);
  }

  creerBoulangerie(requete: BoulangerieCreationRequest) {
    return this.http.post<Boulangerie>(`${this.url}/boulangeries`, requete);
  }

  prolongerAbonnement(boulangerieId: number, requete: ProlongerAbonnementRequest) {
    return this.http.put<Boulangerie>(`${this.url}/boulangeries/${boulangerieId}/prolonger`, requete);
  }

  forcerExpirationEssai(boulangerieId: number) {
    return this.http.put<Boulangerie>(`${this.url}/boulangeries/${boulangerieId}/expirer-essai`, {});
  }

  changerStatutBoulangerie(boulangerieId: number, actif: boolean) {
    const params = new HttpParams().set('actif', actif);
    return this.http.put<Boulangerie>(`${this.url}/boulangeries/${boulangerieId}/statut`, {}, { params });
  }

  // --- Gestion des Utilisateurs et Comptes Globaux ---
  changerStatutCompte(id: number, actif: boolean) {
    const params = new HttpParams().set('actif', actif);
    return this.http.put<Utilisateur>(`${this.url}/utilisateurs/${id}/statut`, {}, { params });
  }

  changerRoleCompte(id: number, role: Role) {
    const params = new HttpParams().set('role', role);
    return this.http.put<Utilisateur>(`${this.url}/utilisateurs/${id}/role`, {}, { params });
  }

  reinitialiserOperations() {
    return this.http.post<void>(`${this.url}/reinitialiser-operations`, {});
  }

  obtenirRadarGroupePdg(date?: string) {
    let params = new HttpParams();
    if (date) {
      params = params.set('date', date);
    }
    return this.http.get<PdgBoulangerieResume[]>(`${this.url}/pdg/groupe`, { params });
  }

  changerBoulangerieActivePdg(boulangerieId: number) {
    return this.http.put<Utilisateur>(`${this.url}/pdg/boulangerie-active/${boulangerieId}`, {});
  }

  obtenirBilanPeriodePdg(periode: 'JOUR' | 'SEMAINE' | 'MOIS', date?: string, boulangerieId?: number) {
    let params = new HttpParams().set('periode', periode);
    if (date) params = params.set('date', date);
    if (boulangerieId) params = params.set('boulangerieId', boulangerieId);
    return this.http.get<PdgBilanPeriode>(`${this.url}/pdg/periode`, { params });
  }
}
