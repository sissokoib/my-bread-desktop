import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Boulangerie, Role, Utilisateur } from '../models/utilisateur.model';
import { AuthService } from '../services/auth.service';
import { messageErreur } from '../services/message-erreur';
import {
  SuperAdminService,
  extraireIdsBoulangeriesPdg,
  extraireRacineEnseigne,
  sauvegarderIdsBoulangeriesPdgLocal,
} from '../services/super-admin.service';
import { UtilisateurService } from '../services/utilisateur.service';

@Component({
  selector: 'app-utilisateur-dialog',
  imports: [FormsModule],
  template: `
    <div class="backdrop" (click)="fermer.emit()">
      <form class="dialog" (click)="$event.stopPropagation()" (ngSubmit)="enregistrer()">
        <div class="dialog-header">
          <h2>{{ utilisateur ? "Modifier l'utilisateur" : 'Nouvel utilisateur' }}</h2>
          <button type="button" class="btn-secondary btn-sm" (click)="fermer.emit()">Fermer</button>
        </div>

        @if (erreur()) {
          <div class="alert alert-error">{{ erreur() }}</div>
        }

        <div class="field">
          <label for="nomUtilisateur">Nom complet</label>
          <input
            id="nomUtilisateur"
            name="nom"
            type="text"
            required
            maxlength="120"
            [(ngModel)]="nom"
            placeholder="Ex. Moussa Coulibaly"
          />
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="telUtilisateur">Téléphone (identifiant de connexion)</label>
            <input
              id="telUtilisateur"
              name="telephone"
              type="tel"
              required
              maxlength="30"
              [(ngModel)]="telephone"
              placeholder="Ex. 75000001"
            />
          </div>

          <div class="field">
            <label for="roleUtilisateur">Rôle</label>
            <select id="roleUtilisateur" name="role" [(ngModel)]="role">
              <option value="ADMIN">Gérant (Fournil / Web)</option>
              <option value="PDG">PDG (Direction / Mobile)</option>
            </select>
          </div>
        </div>

        <!-- SÉLECTION OBLIGATOIRE DE LA BOULANGERIE -->
        <div class="field">
          <label for="boulangerieUtilisateur">
            {{ role === 'PDG' ? 'Boulangerie principale (Siège du PDG) *' : 'Boulangerie rattachée *' }}
          </label>
          <select
            id="boulangerieUtilisateur"
            name="boulangerieId"
            [(ngModel)]="boulangerieId"
            (ngModelChange)="onBoulangeriePrincipaleChange($event)"
            required
          >
            <option [ngValue]="null">-- Sélectionner la boulangerie --</option>
            @for (b of listeBoulangeries(); track b.id) {
              <option [ngValue]="b.id">{{ b.nom }} ({{ b.telephone }})</option>
            }
          </select>
          <p style="margin: 0.35rem 0 0 0; font-size: 0.78rem; color: var(--text-secondary); display: flex; align-items: center; gap: 4px">
            <span class="material-symbols-outlined" style="font-size: 0.95rem; color: #D97706">info</span>
            {{
              role === 'PDG'
                ? 'Un PDG peut superviser 1 à 20+ boulangeries (ex: Buru Gnouma 1 à 20) depuis son Cockpit Exécutif.'
                : 'Les données de ce gérant seront strictement cantonnées à cette seule boulangerie.'
            }}
          </p>
        </div>

        @if (role === 'PDG' && listeBoulangeries().length > 1) {
          <div
            style="
              background: #F8FAFC;
              border: 1.5px solid #CBD5E1;
              border-radius: 12px;
              padding: 0.85rem 1rem;
              margin-bottom: 0.9rem;
            "
          >
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.5rem">
              <div>
                <div style="font-weight: 800; font-size: 0.85rem; color: #1E293B; display: flex; align-items: center; gap: 6px">
                  <span class="material-symbols-outlined" style="font-size: 1.1rem; color: #8B5A2B">domain</span>
                  <span>Réseau Multi-Boulangeries de ce PDG ({{ boulangeriesPdgSelectionnees().length }} sélectionnée(s))</span>
                </div>
                <div style="font-size: 0.75rem; color: #475569">
                  Cochez toutes les boulangeries qui appartiennent à ce PDG :
                </div>
              </div>
              <div style="display: flex; gap: 0.35rem; flex-wrap: wrap">
                <button
                  type="button"
                  class="btn-secondary btn-sm"
                  style="font-size: 0.73rem; padding: 0.25rem 0.55rem; display: inline-flex; align-items: center; gap: 4px"
                  (click)="cocherMemeEnseigne()"
                >
                  <span class="material-symbols-outlined" style="font-size: 0.9rem">done_all</span>
                  Même enseigne
                </button>
                <button
                  type="button"
                  class="btn-secondary btn-sm"
                  style="font-size: 0.73rem; padding: 0.25rem 0.55rem; display: inline-flex; align-items: center; gap: 4px"
                  (click)="cocherToutesBoulangeries()"
                >
                  <span class="material-symbols-outlined" style="font-size: 0.9rem">select_all</span>
                  Tout cocher
                </button>
              </div>
            </div>

            <div style="max-height: 155px; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 0.4rem; padding-top: 0.25rem">
              @for (b of listeBoulangeries(); track b.id) {
                <label
                  style="
                    display: flex;
                    align-items: center;
                    gap: 0.45rem;
                    padding: 0.38rem 0.55rem;
                    border-radius: 8px;
                    background: #FFFFFF;
                    border: 1px solid #E2E8F0;
                    font-size: 0.78rem;
                    font-weight: 600;
                    cursor: pointer;
                  "
                >
                  <input
                    type="checkbox"
                    [name]="'boulangeriePdg_' + b.id"
                    [checked]="estBoulangeriePdgCochee(b.id)"
                    (change)="basculerBoulangeriePdg(b.id)"
                  />
                  <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ b.nom }}</span>
                </label>
              }
            </div>
          </div>
        }

        @if (!utilisateur) {
          <div class="field">
            <label for="mdpInitial">Mot de passe initial (8 caractères minimum)</label>
            <input
              id="mdpInitial"
              name="motDePasse"
              type="password"
              required
              minlength="8"
              [(ngModel)]="motDePasse"
            />
          </div>
        } @else {
          <label class="checkbox-line">
            <input type="checkbox" name="actif" [(ngModel)]="actif" />
            Compte actif (peut se connecter)
          </label>
        }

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
export class UtilisateurDialogComponent implements OnInit {
  private readonly service = inject(UtilisateurService);
  private readonly superAdminService = inject(SuperAdminService);
  private readonly auth = inject(AuthService);

  @Input() utilisateur: Utilisateur | null = null;
  @Input() boulangeriesDisponibles?: Boulangerie[];
  @Input() boulangerieIdPreselectionne?: number | null = null;
  @Output() readonly fermer = new EventEmitter<void>();
  @Output() readonly enregistre = new EventEmitter<Utilisateur>();

  protected nom = '';
  protected telephone = '';
  protected role: Role = 'ADMIN';
  protected boulangerieId: number | null = null;
  protected motDePasse = '';
  protected actif = true;
  protected readonly listeBoulangeries = signal<Boulangerie[]>([]);
  protected readonly boulangeriesPdgSelectionnees = signal<number[]>([]);
  protected readonly enCours = signal(false);
  protected readonly erreur = signal<string | null>(null);

  protected estBoulangeriePdgCochee(id: number): boolean {
    return this.boulangeriesPdgSelectionnees().includes(id) || this.boulangerieId === id;
  }

  protected onBoulangeriePrincipaleChange(id: number | null): void {
    if (id && !this.boulangeriesPdgSelectionnees().includes(id)) {
      this.boulangeriesPdgSelectionnees.update((list) => [...list, id]);
    }
  }

  protected basculerBoulangeriePdg(id: number): void {
    if (this.boulangerieId === id) return; // La boulangerie principale reste toujours cochée
    this.boulangeriesPdgSelectionnees.update((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id],
    );
  }

  protected cocherMemeEnseigne(): void {
    const principale = this.listeBoulangeries().find((b) => b.id === this.boulangerieId) ?? this.listeBoulangeries()[0];
    if (!principale) return;
    const racine = extraireRacineEnseigne(principale.nom);
    const ids = this.listeBoulangeries()
      .filter((b) => extraireRacineEnseigne(b.nom) === racine)
      .map((b) => b.id);
    this.boulangeriesPdgSelectionnees.set(ids);
  }

  protected cocherToutesBoulangeries(): void {
    this.boulangeriesPdgSelectionnees.set(this.listeBoulangeries().map((b) => b.id));
  }

  ngOnInit(): void {
    if (this.utilisateur) {
      this.nom = this.utilisateur.nom;
      this.telephone = this.utilisateur.telephone;
      this.role = this.utilisateur.role;
      this.actif = this.utilisateur.actif;
      this.boulangerieId = this.utilisateur.boulangerieId ?? null;
      this.boulangeriesPdgSelectionnees.set(extraireIdsBoulangeriesPdg(this.utilisateur));
    } else if (this.boulangerieIdPreselectionne) {
      this.boulangerieId = this.boulangerieIdPreselectionne;
      this.boulangeriesPdgSelectionnees.set([this.boulangerieIdPreselectionne]);
    } else {
      const connecte = this.auth.utilisateur();
      if (connecte?.boulangerieId) {
        this.boulangerieId = connecte.boulangerieId;
        this.boulangeriesPdgSelectionnees.set([connecte.boulangerieId]);
      }
    }

    if (this.boulangeriesDisponibles && this.boulangeriesDisponibles.length > 0) {
      this.listeBoulangeries.set(this.boulangeriesDisponibles);
    } else {
      this.superAdminService.listerBoulangeries().subscribe({
        next: (boulangeries) => {
          this.listeBoulangeries.set(boulangeries);
          if (!this.boulangerieId && boulangeries.length === 1) {
            this.boulangerieId = boulangeries[0].id;
          }
        },
        error: () => {
          const user = this.auth.utilisateur();
          if (user?.boulangerieId && user.boulangerieNom) {
            this.listeBoulangeries.set([
              {
                id: user.boulangerieId,
                nom: user.boulangerieNom,
                telephone: '',
                plan: 'PRO',
                statutAbonnement: 'ACTIF',
                dateCreation: '',
                dateFinAbonnement: '',
                joursRestants: 30,
                expire: false,
                actif: true,
                nbLivreurs: 0,
                nbClients: 0,
                caTotal: 0,
              },
            ]);
            this.boulangerieId = user.boulangerieId;
          }
        },
      });
    }
  }

  protected enregistrer(): void {
    const nom = this.nom.trim();
    const telephone = this.telephone.trim();
    if (!nom || !telephone) {
      this.erreur.set('Le nom et le téléphone sont obligatoires.');
      return;
    }
    if (!this.utilisateur && this.motDePasse.length < 8) {
      this.erreur.set('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (!this.boulangerieId && this.role !== 'SUPER_ADMIN') {
      this.erreur.set('Veuillez sélectionner la boulangerie à laquelle ce compte est rattaché.');
      return;
    }

    const idsPdg = Array.from(
      new Set([
        ...(this.boulangerieId ? [this.boulangerieId] : []),
        ...this.boulangeriesPdgSelectionnees(),
      ]),
    );
    const posteTag = this.role === 'PDG' ? `PDG Groupe [BOULANGERIES:${idsPdg.join(',')}]` : undefined;

    this.enCours.set(true);
    this.erreur.set(null);
    const requete = this.utilisateur
      ? this.service.modifier(this.utilisateur.id, {
          nom,
          telephone,
          role: this.role,
          actif: this.actif,
          boulangerieId: this.boulangerieId,
          poste: posteTag,
        })
      : this.service.creer({
          nom,
          telephone,
          motDePasse: this.motDePasse,
          role: this.role,
          boulangerieId: this.boulangerieId,
          poste: posteTag,
        });

    requete.subscribe({
      next: (resultat) => {
        if (this.role === 'PDG' && idsPdg.length > 0) {
          sauvegarderIdsBoulangeriesPdgLocal(resultat.id, idsPdg);
          sauvegarderIdsBoulangeriesPdgLocal(resultat.telephone, idsPdg);
        }
        this.enCours.set(false);
        this.enregistre.emit(resultat);
      },
      error: (err) => {
        // Si le numéro existe déjà (409) et qu'on rattache des boulangeries à un PDG existant, mettre à jour ce compte automatiquement !
        if (!this.utilisateur && err?.status === 409) {
          this.superAdminService.obtenirVuePlateforme().subscribe({
            next: (plat) => {
              const telNorm = telephone.replace(/[^0-9]/g, '');
              const existant = (plat.comptes ?? []).find(
                (u) => u.telephone.replace(/[^0-9]/g, '') === telNorm,
              );
              if (existant) {
                const tousIds = Array.from(
                  new Set([
                    ...extraireIdsBoulangeriesPdg(existant),
                    ...idsPdg,
                  ]),
                );
                const nouveauPoste =
                  this.role === 'PDG'
                    ? `PDG Groupe [BOULANGERIES:${tousIds.join(',')}]`
                    : existant.poste;
                this.service
                  .modifier(existant.id, {
                    nom: nom || existant.nom,
                    telephone: existant.telephone,
                    role: this.role,
                    actif: true,
                    boulangerieId: this.boulangerieId ?? existant.boulangerieId,
                    poste: nouveauPoste ?? undefined,
                  })
                  .subscribe({
                    next: (maj) => {
                      sauvegarderIdsBoulangeriesPdgLocal(maj.id, tousIds);
                      sauvegarderIdsBoulangeriesPdgLocal(maj.telephone, tousIds);
                      this.enCours.set(false);
                      this.enregistre.emit(maj);
                    },
                    error: (err2) => {
                      this.enCours.set(false);
                      this.erreur.set(messageErreur(err2));
                    },
                  });
              } else {
                this.enCours.set(false);
                this.erreur.set(messageErreur(err));
              }
            },
            error: () => {
              this.enCours.set(false);
              this.erreur.set(messageErreur(err));
            },
          });
          return;
        }
        this.enCours.set(false);
        this.erreur.set(messageErreur(err));
      },
    });
  }
}
