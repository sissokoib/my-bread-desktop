import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  ConsommableAjustementRequest,
  ConsommableFournil,
  ConsommableRequest,
  ConsommableUrgenceRequest,
} from '../models/consommable.model';
import { API_URL } from './api.config';

export * from '../models/consommable.model';

@Injectable({ providedIn: 'root' })
export class ConsommableService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/consommables`;

  lister() {
    return this.http.get<ConsommableFournil[]>(this.url);
  }

  creer(requete: ConsommableRequest) {
    return this.http.post<ConsommableFournil>(this.url, requete);
  }

  ajuster(id: number, requete: ConsommableAjustementRequest) {
    return this.http.patch<ConsommableFournil>(`${this.url}/${id}/ajuster`, requete);
  }

  signalerUrgence(id: number, requete: ConsommableUrgenceRequest) {
    return this.http.put<ConsommableFournil>(`${this.url}/${id}/urgence`, requete);
  }

  listerAlertesPdg(tous = false) {
    const params = new HttpParams().set('tous', tous);
    return this.http.get<ConsommableFournil[]>(`${this.url}/pdg/alertes`, { params });
  }
}
