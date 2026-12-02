export type CriticiteAudit = 'CRITIQUE' | 'WARNING' | 'INFO';

export interface AuditLog {
  id: number;
  boulangerieId: number | null;
  boulangerieNom: string;
  utilisateurId: number | null;
  acteurNom: string;
  acteurRole: string;
  action: string;
  criticite: CriticiteAudit;
  cibleType?: string | null;
  cibleId?: number | null;
  dateCible?: string | null;
  details: string;
  createdAt: string;
}

export interface AuditEvenementRequest {
  action: string;
  criticite?: CriticiteAudit;
  cibleType?: string;
  cibleId?: number;
  dateCible?: string;
  details: string;
}
