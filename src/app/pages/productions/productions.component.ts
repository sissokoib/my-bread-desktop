import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { catchError, forkJoin, of } from 'rxjs';
import { ProductionDialogComponent } from '../../dialogs/production-dialog.component';
import { ConsommableFournil } from '../../models/consommable.model';
import { Production, StockDisponible } from '../../models/operations.model';
import { Produit } from '../../models/produit.model';
import { CommandeService } from '../../services/commande.service';
import { ConsommableService } from '../../services/consommable.service';
import { ApprovisionnementFarine, BilanFarine, FarineService } from '../../services/farine.service';
import { messageErreur } from '../../services/message-erreur';
import { ProductionService } from '../../services/production.service';
import { ProduitService } from '../../services/produit.service';

@Component({
  selector: 'app-productions',
  imports: [FormsModule, DecimalPipe, ProductionDialogComponent],
  templateUrl: './productions.component.html',
  styleUrl: './productions.component.css',
})
export class ProductionsComponent implements OnInit {
  private readonly productionService = inject(ProductionService);
  private readonly produitService = inject(ProduitService);
  private readonly farineService = inject(FarineService);
  private readonly commandeService = inject(CommandeService);
  private readonly consommableService = inject(ConsommableService);

  protected readonly productions = signal<Production[]>([]);
  protected readonly produits = signal<Produit[]>([]);
  protected readonly stocksJour = signal<StockDisponible[]>([]);
  protected readonly bilanFarine = signal<BilanFarine | null>(null);
  protected readonly approvisionnements = signal<ApprovisionnementFarine[]>([]);
  protected readonly intrants = signal<ConsommableFournil[]>([]);
  protected readonly dateFiltre = signal(new Date().toISOString().slice(0, 10));
  protected readonly dialogOuvert = signal(false);
  protected readonly dialogFarineOuvert = signal(false);
  protected readonly dialogConsommableOuvert = signal(false);
  protected readonly erreur = signal<string | null>(null);
  protected readonly notification = signal<string | null>(null);
  protected readonly enCoursFarine = signal(false);

  protected nouveauConsommable = {
    nom: '',
    unite: 'unités',
    quantite: 5,
    seuilAlerte: 2,
    icone: 'inventory_2',
  };

  /** Seuil standard de rendement attendu par sac de 50kg (pains / sac). */
  protected readonly seuilRendementStandard = 280;

  protected nombreSacsFarine = 50;
  protected fournisseurFarine = 'Grands Moulins';
  protected prixUnitaireFarine = 22500;

  protected get montantTotalFarine(): number {
    return (this.nombreSacsFarine || 0) * (this.prixUnitaireFarine || 0);
  }

  protected readonly produitsActifs = computed(() =>
    this.produits().filter((p) => p.actif),
  );
  protected readonly totalQuantite = computed(() =>
    this.productions().reduce((acc, p) => acc + p.totalQuantite, 0),
  );
  protected readonly totalCommandesJour = computed(() =>
    this.stocksJour().reduce((acc, s) => acc + s.quantiteCommandee, 0),
  );
  protected readonly resteAProduire = computed(() =>
    Math.max(0, this.totalCommandesJour() - this.totalQuantite()),
  );
  protected readonly sacsFarineRecommandes = computed(() =>
    Math.ceil(this.resteAProduire() / 270),
  );
  protected readonly totalValeurVente = computed(() =>
    this.productions().reduce((acc, p) => acc + p.valeurVenteTotale, 0),
  );
  protected readonly totalCoutRevient = computed(() =>
    this.productions().reduce((acc, p) => acc + p.coutRevientTotal, 0),
  );

  protected readonly nbIntrantsEnAlerte = computed(() =>
    this.intrants().filter((i) => i.enAlerte || i.besoinReappro || i.quantite <= i.seuilAlerte).length,
  );

  protected rendementFournee(p: Production): number {
    if (p.rendementObtenu && p.rendementObtenu > 0) return p.rendementObtenu;
    if (p.sacsFarineUtilises && p.sacsFarineUtilises > 0) {
      return Math.round(p.totalQuantite / p.sacsFarineUtilises);
    }
    return 0;
  }

  protected ajusterIntrant(id: number, delta: number): void {
    this.consommableService.ajuster(id, { delta }).subscribe({
      next: (maj) => {
        this.intrants.update((liste) => liste.map((i) => (i.id === maj.id ? maj : i)));
      },
      error: (err) => this.erreur.set(messageErreur(err)),
    });
  }

  protected signalerBesoinPdg(item: ConsommableFournil): void {
    if (item.besoinReappro) {
      this.consommableService
        .signalerUrgence(item.id, { besoinReappro: false })
        .subscribe({
          next: (maj) => {
            this.intrants.update((liste) => liste.map((i) => (i.id === maj.id ? maj : i)));
            this.afficherNotification(`Alerte de réapprovisionnement levée pour « ${item.nom} ».`);
          },
          error: (err) => this.erreur.set(messageErreur(err)),
        });
      return;
    }

    const note = prompt(
      `Signaler au PDG un besoin urgent pour « ${item.nom} » (Stock actuel : ${item.quantite} ${item.unite}) :`,
      `Stock bas (${item.quantite} ${item.unite} restant) — réapprovisionnement urgent souhaité`,
    );
    if (note === null) return;

    this.consommableService
      .signalerUrgence(item.id, {
        besoinReappro: true,
        noteUrgence: note.trim() || `Besoin urgent : ${item.nom}`,
      })
      .subscribe({
        next: (maj) => {
          this.intrants.update((liste) => liste.map((i) => (i.id === maj.id ? maj : i)));
          this.afficherNotification(`📢 Besoin de « ${item.nom} » signalé directement sur le Cockpit du PDG.`);
        },
        error: (err) => this.erreur.set(messageErreur(err)),
      });
  }

  protected creerConsommable(): void {
    if (!this.nouveauConsommable.nom.trim()) return;
    this.consommableService
      .creer({
        nom: this.nouveauConsommable.nom.trim(),
        unite: this.nouveauConsommable.unite.trim() || 'unités',
        quantite: Math.max(0, this.nouveauConsommable.quantite || 0),
        seuilAlerte: Math.max(0, this.nouveauConsommable.seuilAlerte || 1),
        icone: this.nouveauConsommable.icone || 'inventory_2',
      })
      .subscribe({
        next: (cree) => {
          this.intrants.update((liste) => [...liste, cree]);
          this.dialogConsommableOuvert.set(false);
          this.nouveauConsommable = { nom: '', unite: 'unités', quantite: 5, seuilAlerte: 2, icone: 'inventory_2' };
          this.afficherNotification(`Consommable « ${cree.nom} » ajouté au suivi fournil.`);
        },
        error: (err) => this.erreur.set(messageErreur(err)),
      });
  }

  private afficherNotification(msg: string): void {
    this.notification.set(msg);
    setTimeout(() => {
      if (this.notification() === msg) this.notification.set(null);
    }, 4500);
  }

  protected filtrerDateRapide(cible: 'AUJOURDHUI' | 'HIER' | 'TOUT'): void {
    if (cible === 'TOUT') {
      this.changerDate('');
    } else if (cible === 'AUJOURDHUI') {
      this.changerDate(new Date().toISOString().slice(0, 10));
    } else {
      const hier = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      this.changerDate(hier);
    }
  }

  ngOnInit(): void {
    forkJoin({
      productions: this.productionService.lister(this.dateFiltre() || undefined).pipe(catchError(() => of([]))),
      produits: this.produitService.lister().pipe(catchError(() => of([]))),
      stocksJour: this.commandeService.stockDisponible(this.dateFiltre() || undefined).pipe(catchError(() => of([]))),
      bilanFarine: this.farineService.obtenirBilan().pipe(catchError(() => of(null))),
      approvisionnements: this.farineService.listerApprovisionnements().pipe(catchError(() => of([]))),
      consommables: this.consommableService.lister().pipe(catchError(() => of([] as ConsommableFournil[]))),
    }).subscribe({
      next: ({ productions, produits, stocksJour, bilanFarine, approvisionnements, consommables }) => {
        this.productions.set(productions);
        this.produits.set(produits);
        this.stocksJour.set(stocksJour);
        if (bilanFarine) this.bilanFarine.set(bilanFarine);
        this.approvisionnements.set(approvisionnements);
        this.intrants.set(consommables);
      },
      error: (err) => this.erreur.set(messageErreur(err)),
    });
  }

  protected changerDate(date: string): void {
    this.dateFiltre.set(date);
    this.chargerProductions();
  }

  protected apresCreation(): void {
    this.dialogOuvert.set(false);
    this.chargerProductions();
  }

  protected enregistrerFarine(): void {
    if (!this.nombreSacsFarine || this.nombreSacsFarine <= 0) return;
    this.enCoursFarine.set(true);
    this.farineService
      .ajouterApprovisionnement({
        nombreSacs: this.nombreSacsFarine,
        fournisseur: this.fournisseurFarine.trim() || 'Fournisseur Farine',
        prixTotal: this.montantTotalFarine,
      })
      .subscribe({
        next: () => {
          this.enCoursFarine.set(false);
          this.dialogFarineOuvert.set(false);
          this.chargerProductions();
        },
        error: (err) => {
          this.enCoursFarine.set(false);
          this.erreur.set(messageErreur(err));
        },
      });
  }

  protected supprimer(p: Production): void {
    if (!confirm(`Supprimer la fournée #${p.id} du ${p.dateProduction} (${p.totalQuantite} pains) ?`)) {
      return;
    }
    this.productionService.supprimer(p.id).subscribe({
      next: () => {
        this.afficherNotification(`Fournée #${p.id} supprimée.`);
        this.chargerProductions();
      },
      error: (err) => this.erreur.set(messageErreur(err)),
    });
  }

  private chargerProductions(): void {
    forkJoin({
      productions: this.productionService.lister(this.dateFiltre() || undefined).pipe(catchError(() => of([]))),
      stocksJour: this.commandeService.stockDisponible(this.dateFiltre() || undefined).pipe(catchError(() => of([]))),
      bilanFarine: this.farineService.obtenirBilan().pipe(catchError(() => of(null))),
      approvisionnements: this.farineService.listerApprovisionnements().pipe(catchError(() => of([]))),
      consommables: this.consommableService.lister().pipe(catchError(() => of([] as ConsommableFournil[]))),
    }).subscribe({
      next: ({ productions, stocksJour, bilanFarine, approvisionnements, consommables }) => {
        this.productions.set(productions);
        this.stocksJour.set(stocksJour);
        if (bilanFarine) this.bilanFarine.set(bilanFarine);
        this.approvisionnements.set(approvisionnements);
        this.intrants.set(consommables);
        this.erreur.set(null);
      },
      error: (err) => this.erreur.set(messageErreur(err)),
    });
  }
}
