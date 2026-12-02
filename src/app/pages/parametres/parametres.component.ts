import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ProduitsComponent } from '../produits/produits.component';
import { UtilisateursComponent } from '../utilisateurs/utilisateurs.component';
import { ZonesComponent } from '../zones/zones.component';

export type OngletParametres = 'produits' | 'zones' | 'equipes';

@Component({
  selector: 'app-parametres',
  imports: [ProduitsComponent, ZonesComponent, UtilisateursComponent],
  template: `
    <div class="parametres-shell">
      <div class="card parametres-header-card">
        <div class="parametres-title-row">
          <div>
            <h1 style="margin: 0; font-size: 1.35rem; font-weight: 900; color: #2C1810; display: flex; align-items: center; gap: 0.5rem">
              <span class="material-symbols-outlined" style="color: #8B5A2B; font-size: 1.5rem">tune</span>
              Paramètres de la Boulangerie
            </h1>
            <p class="page-sub" style="margin: 0.25rem 0 0 0">
              Configuration regroupée : tarifs des pains, quartiers de livraison et gestion de l'équipe.
            </p>
          </div>

          <div class="parametres-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              class="param-tab-btn"
              [class.active]="ongletActif() === 'produits'"
              (click)="choisirOnglet('produits')"
            >
              <span class="material-symbols-outlined">bakery_dining</span>
              <span>Produits &amp; Tarifs</span>
            </button>

            <button
              type="button"
              role="tab"
              class="param-tab-btn"
              [class.active]="ongletActif() === 'zones'"
              (click)="choisirOnglet('zones')"
            >
              <span class="material-symbols-outlined">location_on</span>
              <span>Zones &amp; Quartiers</span>
            </button>

            @if (estAdmin()) {
              <button
                type="button"
                role="tab"
                class="param-tab-btn"
                [class.active]="ongletActif() === 'equipes'"
                (click)="choisirOnglet('equipes')"
              >
                <span class="material-symbols-outlined">group</span>
                <span>Équipes &amp; Salaires</span>
              </button>
            }
          </div>
        </div>
      </div>

      @switch (ongletActif()) {
        @case ('produits') {
          <app-produits />
        }
        @case ('zones') {
          <app-zones />
        }
        @case ('equipes') {
          @if (estAdmin()) {
            <app-utilisateurs />
          } @else {
            <app-produits />
          }
        }
      }
    </div>
  `,
  styles: [
    `
      .parametres-shell {
        display: flex;
        flex-direction: column;
        gap: 1.15rem;
      }

      .parametres-header-card {
        padding: 1rem 1.25rem;
        border: 1.5px solid #F3E8D8;
        background: linear-gradient(135deg, #FFFDF9 0%, #FDF8F2 100%);
      }

      .parametres-title-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 1rem;
      }

      .parametres-tabs {
        display: inline-flex;
        flex-wrap: wrap;
        gap: 0.45rem;
        background: #F3ECE2;
        padding: 4px;
        border-radius: 12px;
      }

      .param-tab-btn {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        padding: 0.5rem 0.95rem;
        border: none;
        border-radius: 9px;
        background: transparent;
        color: #5D4037;
        font-size: 0.85rem;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.18s ease;
      }

      .param-tab-btn .material-symbols-outlined {
        font-size: 1.1rem;
      }

      .param-tab-btn:hover {
        background: rgba(255, 255, 255, 0.55);
        color: #2C1810;
      }

      .param-tab-btn.active {
        background: #FFFFFF;
        color: #8B5A2B;
        box-shadow: 0 2px 8px rgba(44, 24, 16, 0.1);
      }
    `,
  ],
})
export class ParametresComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  protected readonly estAdmin = computed(() =>
    this.auth.aRole('SUPER_ADMIN', 'ADMIN'),
  );

  protected readonly ongletActif = signal<OngletParametres>('produits');

  ngOnInit(): void {
    this.route.queryParamMap.subscribe((params) => {
      const tab = params.get('tab');
      if (tab === 'zones' || tab === 'produits') {
        this.ongletActif.set(tab);
      } else if (tab === 'equipes' && this.estAdmin()) {
        this.ongletActif.set('equipes');
      }
    });
  }

  protected choisirOnglet(tab: OngletParametres): void {
    this.ongletActif.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab },
      queryParamsHandling: 'merge',
    });
  }
}
