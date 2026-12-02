import { DecimalPipe } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Produit, enregistrerPrixLivreur, obtenirPrixLivreur } from '../models/produit.model';
import { messageErreur } from '../services/message-erreur';
import { ProduitService } from '../services/produit.service';

@Component({
  selector: 'app-produit-dialog',
  imports: [FormsModule, DecimalPipe],
  template: `
    <div class="backdrop" (click)="fermer.emit()">
      <form class="dialog" style="max-width: 560px; width: 95%" (click)="$event.stopPropagation()" (ngSubmit)="enregistrer()">
        <div class="dialog-header">
          <div>
            <h2>{{ produit ? 'Modifier le produit' : 'Nouveau produit' }}</h2>
            <p class="page-sub">Définissez le prix de vente à la caisse, le tarif livreur et le coût de revient.</p>
          </div>
          <button type="button" class="btn-secondary btn-sm" (click)="fermer.emit()">Fermer</button>
        </div>

        @if (erreur()) {
          <div class="alert alert-error">{{ erreur() }}</div>
        }

        <div class="field">
          <label for="nomProduit">Nom du produit *</label>
          <input
            id="nomProduit"
            name="nom"
            type="text"
            required
            maxlength="100"
            [(ngModel)]="nom"
            placeholder="Ex. Baguette, Gros pain, Pain de mie…"
          />
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="prixVente">Prix Caisse / Client (FCFA) *</label>
            <input
              id="prixVente"
              name="prixVente"
              type="number"
              min="0"
              step="5"
              required
              [(ngModel)]="prixVente"
            />
            <span class="field-hint">Prix vendu directement aux clients à la caisse.</span>
          </div>

          <div class="field">
            <label for="prixLivreur">Prix Livreur / Gros (FCFA)</label>
            <input
              id="prixLivreur"
              name="prixLivreur"
              type="number"
              min="0"
              step="5"
              [(ngModel)]="prixLivreur"
            />
            <span class="field-hint">Tarif facturé au livreur lors des tournées.</span>
          </div>
        </div>

        <div class="field">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.3rem">
            <label for="coutRevient" style="margin-bottom: 0">Coût de revient d'1 pain au fournil (FCFA)</label>
            <button
              type="button"
              (click)="basculerCalculateurSac()"
              style="
                background: #FEF3C7;
                color: #92400E;
                border: 1px solid #F59E0B;
                border-radius: 8px;
                padding: 0.28rem 0.65rem;
                font-size: 0.78rem;
                font-weight: 700;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
              "
            >
              <span class="material-symbols-outlined" style="font-size: 1rem">calculate</span>
              <span>{{ afficherCalculateurSac() ? "Masquer l'aide au calcul" : "Calculer avec 1 sac de farine" }}</span>
            </button>
          </div>
          <input
            id="coutRevient"
            name="coutRevient"
            type="number"
            min="0"
            step="1"
            [(ngModel)]="coutRevient"
          />
          <span class="field-hint">Ce que vous coûte la fabrication d'1 seul pain (farine + levure + cuisson).</span>
        </div>

        @if (afficherCalculateurSac()) {
          <div
            style="
              background: #F8FAFC;
              border: 1.5px solid #CBD5E1;
              border-radius: 12px;
              padding: 0.85rem 1rem;
              margin-bottom: 0.85rem;
            "
          >
            <div style="font-weight: 800; font-size: 0.86rem; color: #1E293B; margin-bottom: 0.2rem; display: flex; align-items: center; gap: 6px">
              <span class="material-symbols-outlined" style="font-size: 1.1rem; color: #8B5A2B">calculate</span>
              <span>Calcul automatique sur 1 sac de farine (50 kg)</span>
            </div>
            <div style="font-size: 0.76rem; color: #475569; margin-bottom: 0.7rem">
              Modifiez simplement vos prix habituels ci-dessous : le coût d'1 pain se remplit tout seul !
            </div>

            <div class="form-grid" style="gap: 0.65rem">
              <div class="field" style="margin-bottom: 0">
                <label style="font-size: 0.76rem">1. Prix d'1 sac de farine (50 kg)</label>
                <input
                  type="number"
                  name="calcPrixSacFarine"
                  min="0"
                  step="500"
                  [(ngModel)]="calcPrixSacFarine"
                  (ngModelChange)="recalculerCoutDepuisSac()"
                />
              </div>

              <div class="field" style="margin-bottom: 0">
                <label style="font-size: 0.76rem">2. Levure + Sel + Améliorant (pour 1 sac)</label>
                <input
                  type="number"
                  name="calcCoutIntrantsSac"
                  min="0"
                  step="100"
                  [(ngModel)]="calcCoutIntrantsSac"
                  (ngModelChange)="recalculerCoutDepuisSac()"
                />
              </div>

              <div class="field" style="margin-bottom: 0">
                <label style="font-size: 0.76rem">3. Bois / Gaz / Courant (pour 1 sac)</label>
                <input
                  type="number"
                  name="calcCoutCuissonSac"
                  min="0"
                  step="100"
                  [(ngModel)]="calcCoutCuissonSac"
                  (ngModelChange)="recalculerCoutDepuisSac()"
                />
              </div>

              <div class="field" style="margin-bottom: 0">
                <label style="font-size: 0.76rem">4. Nombre de pains obtenus avec 1 sac</label>
                <input
                  type="number"
                  name="calcNbPainsParSac"
                  min="1"
                  step="5"
                  [(ngModel)]="calcNbPainsParSac"
                  (ngModelChange)="recalculerCoutDepuisSac()"
                />
              </div>
            </div>

            <div
              style="
                margin-top: 0.7rem;
                padding: 0.55rem 0.75rem;
                background: #ECFDF5;
                border: 1px solid #A7F3D0;
                border-radius: 8px;
                font-size: 0.79rem;
                color: #065F46;
                display: flex;
                justify-content: space-between;
                align-items: center;
                flex-wrap: wrap;
                gap: 0.4rem;
              "
            >
              <span>
                1 sac complet = <strong>{{ coutTotalParSac | number }} FCFA</strong> pour <strong>{{ calcNbPainsParSac || 0 }} pains</strong>
              </span>
              <span style="font-weight: 800; font-size: 0.85rem; color: #047857">
                ➔ {{ coutRevient || 0 | number }} FCFA / pain
              </span>
            </div>
          </div>
        }

        <!-- Récapitulatif automatique des marges -->
        <div style="background: #FFFBEB; border: 1px solid #FCD34D; border-radius: 10px; padding: 0.65rem 0.9rem; margin-bottom: 0.85rem; font-size: 0.8rem; color: #78350F; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem">
          <span>
            Bénéfice Caisse :
            <strong style="color: #059669">+{{ ((prixVente || 0) - (coutRevient || 0)) | number }} F / pain</strong>
          </span>
          <span>
            Bénéfice Livreur :
            <strong style="color: #047857">+{{ ((prixLivreur ?? prixVente ?? 0) - (coutRevient || 0)) | number }} F / pain</strong>
          </span>
          <span>
            Gain du Livreur :
            <strong style="color: #1D4ED8">{{ ((prixVente || 0) - (prixLivreur ?? prixVente ?? 0)) | number }} F / pain</strong>
          </span>
        </div>

        <label class="checkbox-line">
          <input type="checkbox" name="actif" [(ngModel)]="actif" />
          Produit actif (proposé dans les fournées, ventes caisse et livraisons)
        </label>

        <div class="dialog-footer">
          <button type="button" class="btn-secondary" (click)="fermer.emit()">Annuler</button>
          <button type="submit" class="btn-primary" [disabled]="enCours()">
            {{ enCours() ? 'Enregistrement…' : 'Enregistrer' }}
          </button>
        </div>
      </form>
    </div>
  `,
})
export class ProduitDialogComponent implements OnInit {
  private readonly service = inject(ProduitService);

  @Input() produit: Produit | null = null;
  @Output() readonly fermer = new EventEmitter<void>();
  @Output() readonly enregistre = new EventEmitter<Produit>();

  protected nom = '';
  protected prixVente: number | null = 150;
  protected prixLivreur: number | null = 135;
  protected coutRevient: number | null = 92;
  protected actif = true;
  protected readonly enCours = signal(false);
  protected readonly erreur = signal<string | null>(null);
  protected readonly afficherCalculateurSac = signal(false);

  // Assistant simple de calcul du coût de revient à partir d'1 sac de farine de 50 kg
  protected calcPrixSacFarine = 22500;
  protected calcCoutIntrantsSac = 1800;
  protected calcCoutCuissonSac = 1500;
  protected calcNbPainsParSac = 280;

  protected get coutTotalParSac(): number {
    return (this.calcPrixSacFarine || 0) + (this.calcCoutIntrantsSac || 0) + (this.calcCoutCuissonSac || 0);
  }

  protected basculerCalculateurSac(): void {
    const nouvelEtat = !this.afficherCalculateurSac();
    this.afficherCalculateurSac.set(nouvelEtat);
    if (nouvelEtat && (!this.coutRevient || this.coutRevient <= 0)) {
      this.recalculerCoutDepuisSac();
    }
  }

  protected recalculerCoutDepuisSac(): void {
    const nb = this.calcNbPainsParSac || 0;
    if (nb > 0) {
      this.coutRevient = Math.round(this.coutTotalParSac / nb);
    }
  }

  ngOnInit(): void {
    if (this.produit) {
      this.nom = this.produit.nom;
      this.prixVente = this.produit.prixVente;
      this.prixLivreur = obtenirPrixLivreur(this.produit.id, this.produit.prixVente);
      this.coutRevient = this.produit.coutRevient;
      this.actif = this.produit.actif;
    }
  }

  protected enregistrer(): void {
    const nom = this.nom.trim();
    if (!nom || this.prixVente === null || this.prixVente < 0) {
      this.erreur.set('Indiquez un nom et un prix de vente valide.');
      return;
    }
    const payload = {
      nom,
      prixVente: Math.round(this.prixVente),
      coutRevient: this.coutRevient === null ? 0 : Math.round(this.coutRevient),
      actif: this.actif,
    };
    this.enCours.set(true);
    this.erreur.set(null);
    const requete = this.produit
      ? this.service.modifier(this.produit.id, payload)
      : this.service.creer(payload);
    requete.subscribe({
      next: (resultat) => {
        const tarifLivreur =
          this.prixLivreur !== null && this.prixLivreur >= 0
            ? Math.round(this.prixLivreur)
            : Math.round(this.prixVente!);
        enregistrerPrixLivreur(resultat.id, tarifLivreur);
        this.enCours.set(false);
        this.enregistre.emit({ ...resultat, prixLivreur: tarifLivreur });
      },
      error: (err) => {
        this.enCours.set(false);
        this.erreur.set(messageErreur(err));
      },
    });
  }
}
