import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuditEvenementRequest, AuditLog } from '../models/audit.model';
import { API_URL } from './api.config';

export * from '../models/audit.model';

@Injectable({ providedIn: 'root' })
export class AuditService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/audit`;

  listerPourPdg(boulangerieId?: number | null, criticite?: string | null) {
    let params = new HttpParams();
    if (boulangerieId) params = params.set('boulangerieId', boulangerieId);
    if (criticite) params = params.set('criticite', criticite);
    return this.http.get<AuditLog[]>(this.url, { params });
  }

  enregistrerEvenement(requete: AuditEvenementRequest) {
    return this.http.post<AuditLog>(`${this.url}/evenement`, requete);
  }
}
