export interface ConsommableFournil {
  id: number;
  boulangerieId: number | null;
  boulangerieNom: string;
  code: string;
  nom: string;
  unite: string;
  quantite: number;
  seuilAlerte: number;
  icone: string;
  enAlerte: boolean;
  besoinReappro: boolean;
  noteUrgence?: string | null;
  signalePar?: string | null;
  dateSignalement?: string | null;
  updatedAt?: string;
}

export interface ConsommableRequest {
  code?: string;
  nom: string;
  unite: string;
  quantite: number;
  seuilAlerte: number;
  icone?: string;
}

export interface ConsommableAjustementRequest {
  delta?: number;
  quantite?: number;
  seuilAlerte?: number;
}

export interface ConsommableUrgenceRequest {
  besoinReappro: boolean;
  noteUrgence?: string | null;
}
