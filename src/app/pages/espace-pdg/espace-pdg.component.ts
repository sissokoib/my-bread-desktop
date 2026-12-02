import { CommonModule, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of, switchMap } from 'rxjs';
import { AuditLog } from '../../models/audit.model';
import { ConsommableFournil } from '../../models/consommable.model';
import {
  Commande,
  DashboardResume,
  Depense,
  Production,
  Tournee,
} from '../../models/operations.model';
import {
  Boulangerie,
  PdgBilanPeriode,
  PdgBoulangerieResume,
  Utilisateur,
} from '../../models/utilisateur.model';
import { AuditService } from '../../services/audit.service';
import { AuthService } from '../../services/auth.service';
import { CommandeService } from '../../services/commande.service';
import { ConsommableService } from '../../services/consommable.service';
import { DashboardService } from '../../services/dashboard.service';
import { DepenseService } from '../../services/depense.service';
import { BilanFarine, FarineService } from '../../services/farine.service';
import { ProductionService } from '../../services/production.service';
import {
  SuperAdminService,
  extraireIdsBoulangeriesPdg,
  extraireRacineEnseigne,
} from '../../services/super-admin.service';
import { TourneeService } from '../../services/tournee.service';
import { UtilisateurService } from '../../services/utilisateur.service';

const STORAGE_VERSEMENTS_SIEGE_KEY = 'mybread_pdg_versements_siege_v1';

export type FiltreRadarPdg = 'TOUTES' | 'EN_BAISSE' | 'EN_HAUSSE' | 'NON_VERSEES';
export type SectionPdg = 'DASHBOARD' | 'CAISSE' | 'FOURNIL' | 'TOURNEES' | 'EQUIPE';
export type VueDashboardPdg = 'JOUR' | 'PERIODE' | 'AUDIT';

@Component({
  selector: 'app-espace-pdg',
  imports: [CommonModule, FormsModule, DecimalPipe, RouterLink],
  templateUrl: './espace-pdg.component.html',
  styleUrl: './espace-pdg.component.css',
})
export class EspacePdgComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly superAdminService = inject(SuperAdminService);
  private readonly dashboardService = inject(DashboardService);
  private readonly farineService = inject(FarineService);
  private readonly productionService = inject(ProductionService);
  private readonly tourneeService = inject(TourneeService);
  private readonly commandeService = inject(CommandeService);
  private readonly depenseService = inject(DepenseService);
  private readonly utilisateurService = inject(UtilisateurService);
  private readonly consommableService = inject(ConsommableService);
  private readonly auditService = inject(AuditService);

  protected readonly utilisateurConnecte = this.auth.utilisateur;

  // Section active pilotée par la route du Sidebar (DASHBOARD, CAISSE, FOURNIL, TOURNEES, EQUIPE)
  protected readonly sectionActive = signal<SectionPdg>('DASHBOARD');
  // Sous-vue du cockpit PDG : Jour / Période (7j-Mois) / Audit Anti-Fraude
  protected readonly vueDashboard = signal<VueDashboardPdg>('JOUR');

  // Date & Filtres du Radar Groupe
  protected readonly dateSelectionnee = signal<string>(new Date().toISOString().slice(0, 10));
  protected readonly filtreRadar = signal<FiltreRadarPdg>('TOUTES');
  protected readonly rechercheBoulangerie = signal<string>('');
  protected readonly chargementGroupe = signal<boolean>(false);
  protected readonly notification = signal<string | null>(null);
  protected readonly erreur = signal<string | null>(null);

  // Liste consolidée des boulangeries du PDG
  protected readonly radarBoulangeries = signal<PdgBoulangerieResume[]>([]);

  // Suivi des versements de caisse au Siège du PDG (par date et boulangerieId)
  protected readonly versementsSiege = signal<Record<string, boolean>>(this.chargerVersementsSiege());

  // Boulangerie actuellement inspectée / sélectionnée
  protected readonly boulangerieInspectee = signal<PdgBoulangerieResume | null>(null);
  protected readonly chargementInspection = signal<boolean>(false);

  // Données détaillées de la boulangerie inspectée
  protected readonly resumeInspecte = signal<DashboardResume | null>(null);
  protected readonly farineInspectee = signal<BilanFarine | null>(null);
  protected readonly productionsInspectees = signal<Production[]>([]);
  protected readonly tourneesInspectees = signal<Tournee[]>([]);
  protected readonly commandesInspectees = signal<Commande[]>([]);
  protected readonly depensesInspectees = signal<Depense[]>([]);
  protected readonly equipeInspectee = signal<Utilisateur[]>([]);

  // Consommables critiques (Gaz, Bois, Levure...), Vue Période (7j/Mois), Audit Anti-Fraude
  protected readonly consommablesGroupe = signal<ConsommableFournil[]>([]);
  protected readonly bilanPeriode = signal<PdgBilanPeriode | null>(null);
  protected readonly periodeMode = signal<'SEMAINE' | 'MOIS'>('SEMAINE');
  protected readonly chargementPeriode = signal<boolean>(false);
  protected readonly auditLogs = signal<AuditLog[]>([]);
  protected readonly chargementAudit = signal<boolean>(false);
  protected readonly filtreAuditCriticite = signal<'TOUTES' | 'CRITIQUE' | 'WARNING' | 'INFO'>('TOUTES');
  protected readonly filtreAuditBoulangerieId = signal<number | null>(null);

  // Modal de Transfert Inter-Boulangeries de sacs de farine
  protected readonly modalTransfertOuvert = signal<boolean>(false);
  protected transfertSourceId: number | null = null;
  protected transfertDestinationId: number | null = null;
  protected transfertNbSacs = 10;
  protected transfertMotif = 'Dépannage inter-boulangeries du groupe';

  // =========================================================================
  // KPI CONSOLIDÉS DU GROUPE (CUMUL DES 1 À 20+ BOULANGERIES DU PDG)
  // =========================================================================
  protected readonly nbTotalBoulangeries = computed(() => this.radarBoulangeries().length);

  protected readonly caTotalGroupeJour = computed(() =>
    this.radarBoulangeries().reduce((s, b) => s + Math.max(b.ventesJour || 0, b.encaisseJour || 0), 0),
  );

  protected readonly caTotalGroupeHier = computed(() =>
    this.radarBoulangeries().reduce((s, b) => s + (b.ventesHier || 0), 0),
  );

  protected readonly evolutionCaGroupePct = computed(() => {
    const hier = this.caTotalGroupeHier();
    const jour = this.caTotalGroupeJour();
    if (hier <= 0) return null;
    return Math.round(((jour - hier) / hier) * 100);
  });

  protected readonly encaisseTotalGroupe = computed(() =>
    this.radarBoulangeries().reduce((s, b) => s + (b.encaisseJour || 0), 0),
  );

  protected readonly depensesTotalGroupe = computed(() =>
    this.radarBoulangeries().reduce((s, b) => s + (b.depensesJour || 0), 0),
  );

  protected readonly soldeNetTotalGroupe = computed(() =>
    this.encaisseTotalGroupe() - this.depensesTotalGroupe(),
  );

  protected readonly beneficeTotalGroupe = computed(() =>
    this.radarBoulangeries().reduce((s, b) => s + (b.beneficeEstimeJour || 0), 0),
  );

  protected readonly painsProduitsTotalGroupe = computed(() =>
    this.radarBoulangeries().reduce((s, b) => s + (b.quantiteProduiteJour || 0), 0),
  );

  protected readonly sacsUtilisesTotalGroupe = computed(() =>
    this.radarBoulangeries().reduce((s, b) => s + (b.sacsFarineUtilisesJour || 0), 0),
  );

  protected readonly stockFarineTotalGroupe = computed(() =>
    this.radarBoulangeries().reduce((s, b) => s + (b.stockFarineSacs || 0), 0),
  );

  protected readonly rendementMoyenGroupe = computed(() => {
    const sacs = this.sacsUtilisesTotalGroupe();
    const pains = this.painsProduitsTotalGroupe();
    if (sacs > 0) {
      return Math.round(pains / sacs);
    }
    const avecRendement = this.radarBoulangeries().filter((b) => b.rendementReelJour > 0);
    if (avecRendement.length === 0) return 275;
    return Math.round(
      avecRendement.reduce((s, b) => s + b.rendementReelJour, 0) / avecRendement.length,
    );
  });

  protected estEnBaisseOuAnomalie(b: PdgBoulangerieResume): boolean {
    if (b.ventesHier > 0 && b.ventesJour < b.ventesHier * 0.88) return true;
    if (b.sacsFarineUtilisesJour > 0 && b.rendementReelJour < (b.rendementCible || 270) - 10) return true;
    if (b.stockFarineSacs <= (b.seuilAlerteFarine || 10)) return true;
    if (b.depensesJour > b.encaisseJour && b.depensesJour > 0) return true;
    return false;
  }

  protected evolutionBoulangeriePct(b: PdgBoulangerieResume): number | null {
    if (!b.ventesHier || b.ventesHier <= 0) return null;
    return Math.round(((b.ventesJour - b.ventesHier) / b.ventesHier) * 100);
  }

  protected readonly boulangeriesEnBaisse = computed(() =>
    this.radarBoulangeries().filter((b) => this.estEnBaisseOuAnomalie(b)),
  );

  protected readonly boulangeriesPerformantes = computed(() =>
    this.radarBoulangeries().filter((b) => !this.estEnBaisseOuAnomalie(b)),
  );

  protected readonly alertesConsommablesGroupe = computed(() =>
    this.consommablesGroupe().filter((c) => c.besoinReappro || c.enAlerte || c.quantite <= c.seuilAlerte),
  );

  protected readonly consommablesBoulangerieInspectee = computed(() => {
    const b = this.boulangerieInspectee();
    if (!b) return [];
    return this.consommablesGroupe().filter((c) => c.boulangerieId === b.boulangerieId);
  });

  protected readonly nbAuditCritiques = computed(() =>
    this.auditLogs().filter((a) => a.criticite === 'CRITIQUE').length,
  );

  protected readonly auditLogsFiltres = computed(() => {
    const crit = this.filtreAuditCriticite();
    const bId = this.filtreAuditBoulangerieId();
    return this.auditLogs().filter((a) => {
      if (crit !== 'TOUTES' && a.criticite !== crit) return false;
      if (bId !== null && a.boulangerieId !== bId) return false;
      return true;
    });
  });

  protected readonly nbRecettesVerseesSiege = computed(() =>
    this.radarBoulangeries().filter((b) => this.estRecetteVerseeSiege(b.boulangerieId)).length,
  );

  protected readonly nbRecettesNonVerseesSiege = computed(() =>
    this.radarBoulangeries().filter((b) => !this.estRecetteVerseeSiege(b.boulangerieId)).length,
  );

  protected readonly boulangeriesRadarFiltrees = computed(() => {
    const filtre = this.filtreRadar();
    const q = this.rechercheBoulangerie().trim().toLowerCase();
    let liste = [...this.radarBoulangeries()];

    if (filtre === 'EN_BAISSE') {
      liste = liste.filter((b) => this.estEnBaisseOuAnomalie(b));
    } else if (filtre === 'EN_HAUSSE') {
      liste = liste.filter((b) => !this.estEnBaisseOuAnomalie(b));
    } else if (filtre === 'NON_VERSEES') {
      liste = liste.filter((b) => !this.estRecetteVerseeSiege(b.boulangerieId));
    }

    if (q) {
      liste = liste.filter(
        (b) =>
          b.nom.toLowerCase().includes(q) ||
          (b.adresse && b.adresse.toLowerCase().includes(q)) ||
          b.gerantNom.toLowerCase().includes(q) ||
          b.gerantTelephone.includes(q),
      );
    }

    return liste.sort((a, b) => {
      const aAlerte = this.estEnBaisseOuAnomalie(a) ? 1 : 0;
      const bAlerte = this.estEnBaisseOuAnomalie(b) ? 1 : 0;
      if (aAlerte !== bAlerte) return bAlerte - aAlerte;
      return b.ventesJour - a.ventesJour;
    });
  });

  // =========================================================================
  // DIAGNOSTIC AUTOMATIQUE DE LA BOULANGERIE SÉLECTIONNÉE
  // =========================================================================
  protected readonly diagnosticsBoulangerieInspectee = computed(() => {
    const b = this.boulangerieInspectee();
    if (!b) return [];
    const motifs: { type: 'danger' | 'warning' | 'success'; icone: string; texte: string }[] = [];
    const evol = this.evolutionBoulangeriePct(b);
    const moyGroupe = this.rendementMoyenGroupe();

    if (evol !== null && evol < -10) {
      motifs.push({
        type: 'danger',
        icone: 'trending_down',
        texte: `Chiffre d'affaires en baisse de ${evol}% par rapport à hier (${b.ventesJour.toLocaleString('fr-FR')} F contre ${b.ventesHier.toLocaleString('fr-FR')} F hier).`,
      });
    } else if (evol !== null && evol >= 0) {
      motifs.push({
        type: 'success',
        icone: 'trending_up',
        texte: `Chiffre d'affaires stable ou en progression (+${evol}% vs hier : ${this.caReelInspecte().toLocaleString('fr-FR')} FCFA).`,
      });
    }

    if (b.quantiteProduiteJour === 0) {
      motifs.push({
        type: 'danger',
        icone: 'error',
        texte: `Aucune fournée de production n'a été enregistrée par le gérant pour cette date (0 pain produit).`,
      });
    } else if (b.sacsFarineUtilisesJour > 0) {
      const cible = b.rendementCible || 270;
      if (b.rendementReelJour < cible - 8 || b.rendementReelJour < moyGroupe - 10) {
        const ref = Math.max(cible, moyGroupe);
        const painsManquants = Math.max(0, Math.round((ref - b.rendementReelJour) * b.sacsFarineUtilisesJour));
        motifs.push({
          type: 'danger',
          icone: 'warning',
          texte: `Sous-rendement farine détecté : ${b.rendementReelJour} pains/sac obtenus (cible/moyenne : ${ref} pains/sac). Écart estimé : ~${painsManquants} pains manquants sur ${b.sacsFarineUtilisesJour} sac(s).`,
        });
      } else {
        motifs.push({
          type: 'success',
          icone: 'verified',
          texte: `Bon rendement au fournil : ${b.rendementReelJour} pains/sac sur ${b.sacsFarineUtilisesJour} sac(s) pétris (${b.quantiteProduiteJour} pains sortis du four).`,
        });
      }
    }

    if (b.depensesJour > 0) {
      const ratioDep = b.encaisseJour > 0 ? Math.round((b.depensesJour / b.encaisseJour) * 100) : 100;
      if (ratioDep >= 45) {
        motifs.push({
          type: 'warning',
          icone: 'account_balance_wallet',
          texte: `Dépenses gérant élevées : ${b.depensesJour.toLocaleString('fr-FR')} FCFA décaissés (${ratioDep}% des entrées de caisse).`,
        });
      }
    }

    const creditsTournees = this.totalCreditsTourneesInspectees();
    if (creditsTournees > 0) {
      motifs.push({
        type: 'warning',
        icone: 'local_shipping',
        texte: `Crédits / Reste à verser par les livreurs sur les tournées du jour : ${creditsTournees.toLocaleString('fr-FR')} FCFA non encore encaissés.`,
      });
    }

    if (b.stockFarineSacs <= (b.seuilAlerteFarine || 10)) {
      motifs.push({
        type: 'danger',
        icone: 'inventory_2',
        texte: `Stock de farine bas en magasin : il ne reste que ${b.stockFarineSacs} sac(s) (seuil d'alerte : ${b.seuilAlerteFarine} sacs).`,
      });
    }

    return motifs;
  });

  // =========================================================================
  // SOUS-TOTAUX PAR SECTION (CAISSE, FOURNIL, TOURNÉES, ÉQUIPE)
  // =========================================================================
  protected readonly ventesCaisseInspectees = computed(() =>
    this.commandesInspectees().filter((c) => c.remarques?.includes('[DIRECTE]')),
  );

  protected readonly totalVentesDirectesInspectees = computed(() =>
    this.ventesCaisseInspectees().reduce((s, c) => s + (c.montantTotal || 0), 0),
  );

  protected readonly commandesClientsInspectees = computed(() =>
    this.commandesInspectees().filter((c) => !c.remarques?.includes('[DIRECTE]')),
  );

  protected readonly totalVentesTourneesInspectees = computed(() =>
    this.tourneesInspectees().reduce((s, t) => s + (t.totalVentes || 0), 0),
  );

  protected readonly totalEncaisseTourneesInspectees = computed(() =>
    this.tourneesInspectees().reduce((s, t) => s + (t.totalEncaisse || 0), 0),
  );

  protected readonly totalCreditsTourneesInspectees = computed(() =>
    this.tourneesInspectees().reduce((s, t) => s + Math.max(0, (t.totalVentes || 0) - (t.totalEncaisse || 0)), 0),
  );

  protected readonly membresEquipeInspectee = computed(() =>
    this.equipeInspectee().filter((u) => u.role !== 'SUPER_ADMIN' && u.role !== 'PDG'),
  );

  protected readonly employesDirectsInspectes = computed(() =>
    this.membresEquipeInspectee().filter((u) => u.role !== 'LIVREUR'),
  );

  protected readonly livreursEquipeInspectee = computed(() =>
    this.membresEquipeInspectee().filter((u) => u.role === 'LIVREUR'),
  );

  protected readonly totalAbsencesEquipeInspectee = computed(() =>
    this.employesDirectsInspectes().reduce((s, u) => s + (u.nombreAbsences || 0), 0),
  );

  protected readonly totalRetenuesEquipeInspectee = computed(() =>
    this.employesDirectsInspectes().reduce((s, u) => s + (u.totalDeductions || 0), 0),
  );

  // =========================================================================
  // DONNÉES DES GRAPHIQUES DU TABLEAU DE BORD PDG (GROUPE & INSPECTION)
  // =========================================================================
  protected readonly maxCaBoulangerieGroupe = computed(() => {
    const list = this.radarBoulangeries();
    if (list.length === 0) return 1;
    const m = Math.max(...list.map((b) => Math.max(b.ventesJour || 0, b.encaisseJour || 0, b.ventesHier || 0)));
    return m > 0 ? m : 1;
  });

  protected hauteurBarreGroupe(montant: number): number {
    const max = this.maxCaBoulangerieGroupe();
    return Math.max(8, Math.min(100, Math.round(((montant || 0) / max) * 100)));
  }

  protected largeurJaugeRendement(rendement: number, cible: number): number {
    const ref = Math.max(cible || 270, 300);
    return Math.max(6, Math.min(100, Math.round(((rendement || 0) / ref) * 100)));
  }

  protected readonly donutGroupeFinance = computed(() => {
    const enc = Math.max(0, this.encaisseTotalGroupe());
    const dep = Math.max(0, this.depensesTotalGroupe());
    const total = enc + dep || 1;
    const C = 2 * Math.PI * 38;
    const encLen = (enc / total) * C;
    const depLen = (dep / total) * C;
    const tauxNet = enc > 0 ? Math.max(0, Math.round(((enc - dep) / enc) * 100)) : 100;
    return {
      tauxNet,
      encDash: `${encLen} ${C - encLen}`,
      depDash: `${depLen} ${C - depLen}`,
      depOffset: `-${encLen}`,
    };
  });

  protected readonly valeurTheoriqueInspectee = computed(() =>
    this.productionsInspectees().reduce((s, p) => s + (p.valeurVenteTotale || 0), 0),
  );

  protected readonly coutProductionInspecte = computed(() =>
    this.productionsInspectees().reduce((s, p) => s + (p.coutRevientTotal || 0), 0),
  );

  protected readonly caReelInspecte = computed(() => {
    const b = this.boulangerieInspectee();
    if (!b) return 0;
    const totalVentesCaisse = this.totalVentesDirectesInspectees();
    const totalTournees = this.totalVentesTourneesInspectees();
    return Math.max(b.ventesJour || 0, b.encaisseJour || 0, totalVentesCaisse + totalTournees);
  });

  protected readonly donutStockInspecte = computed(() => {
    const b = this.boulangerieInspectee();
    const prod = b?.quantiteProduiteJour || 0;
    const liv = b?.quantiteLivreeJour || 0;
    const vendusCaisse = this.ventesCaisseInspectees().reduce(
      (acc, c) => acc + (c.lignes ?? []).reduce((s, l) => s + (l.quantite || 0), 0),
      0,
    );
    const totalSorti = Math.min(prod, Math.max(liv, vendusCaisse));
    const pctSorti = prod > 0 ? Math.min(100, Math.round((totalSorti / prod) * 100)) : (b && b.encaisseJour > 0 ? 100 : 0);
    const C = 2 * Math.PI * 38;
    const sortiLen = (pctSorti / 100) * C;
    return {
      prod,
      totalSorti,
      restant: Math.max(0, prod - totalSorti),
      pctSorti,
      sortiDash: `${sortiLen} ${C - sortiLen}`,
    };
  });

  protected readonly barresFinancieresInspectees = computed(() => {
    const b = this.boulangerieInspectee();
    if (!b) return [];
    const valTheorique = Math.max(this.valeurTheoriqueInspectee(), this.caReelInspecte());
    const encaisse = b.encaisseJour || 0;
    const coutProd = this.coutProductionInspecte() || b.coutProductionJour || 0;
    const depenses = b.depensesJour || 0;
    const soldeNet = b.soldeNetCaisse || 0;
    const max = Math.max(valTheorique, encaisse, coutProd, depenses, soldeNet, 1);

    return [
      {
        label: 'Fournil',
        montant: valTheorique,
        hauteur: Math.max(10, Math.round((valTheorique / max) * 100)),
        couleur: '#D97706',
      },
      {
        label: 'Encaissé',
        montant: encaisse,
        hauteur: Math.max(10, Math.round((encaisse / max) * 100)),
        couleur: '#059669',
      },
      {
        label: 'Coût',
        montant: coutProd,
        hauteur: Math.max(10, Math.round((coutProd / max) * 100)),
        couleur: '#8B5A2B',
      },
      {
        label: 'Dépenses',
        montant: depenses,
        hauteur: Math.max(10, Math.round((depenses / max) * 100)),
        couleur: '#DC2626',
      },
      {
        label: 'Solde Net',
        montant: Math.max(0, soldeNet),
        hauteur: Math.max(10, Math.round((Math.max(0, soldeNet) / max) * 100)),
        couleur: '#1D4ED8',
      },
    ];
  });

  protected readonly classementIntervenantsInspectes = computed(() => {
    const map = new Map<string, number>();
    for (const v of this.ventesCaisseInspectees()) {
      const nom = `Caisse • ${v.livreurNom || 'Caissier'}`;
      map.set(nom, (map.get(nom) ?? 0) + (v.montantTotal || 0));
    }
    for (const t of this.tourneesInspectees()) {
      const nom = `Livreur • ${t.livreurNom || 'Tournée #' + t.id}`;
      const val = Math.max(t.totalVentes || 0, t.totalEncaisse || 0);
      map.set(nom, (map.get(nom) ?? 0) + val);
    }
    const items = Array.from(map.entries())
      .map(([nom, montant]) => ({ nom, montant }))
      .sort((a, b) => b.montant - a.montant)
      .slice(0, 6);
    const max = Math.max(...items.map((i) => i.montant), 1);
    return items.map((i) => ({
      ...i,
      largeur: Math.max(10, Math.round((i.montant / max) * 100)),
    }));
  });

  ngOnInit(): void {
    this.route.data.subscribe((data) => {
      const sec = (data['section'] as SectionPdg) || 'DASHBOARD';
      this.sectionActive.set(sec);
    });
    this.chargerRadarGroupe();
    this.chargerConsommablesEtAudit();
  }

  protected basculerVueDashboard(vue: VueDashboardPdg): void {
    this.vueDashboard.set(vue);
    if (vue === 'PERIODE') {
      this.chargerBilanPeriode();
    } else if (vue === 'AUDIT') {
      this.chargerAuditLogs();
    }
  }

  protected changerModePeriode(mode: 'SEMAINE' | 'MOIS'): void {
    this.periodeMode.set(mode);
    this.chargerBilanPeriode();
  }

  protected chargerBilanPeriode(): void {
    this.chargementPeriode.set(true);
    const bId = this.boulangerieInspectee()?.boulangerieId;
    this.superAdminService
      .obtenirBilanPeriodePdg(this.periodeMode(), this.dateSelectionnee(), bId)
      .pipe(catchError(() => of(null)))
      .subscribe((bilan) => {
        this.bilanPeriode.set(bilan);
        this.chargementPeriode.set(false);
      });
  }

  protected chargerAuditLogs(): void {
    this.chargementAudit.set(true);
    this.auditService
      .listerPourPdg()
      .pipe(catchError(() => of([] as AuditLog[])))
      .subscribe((logs) => {
        this.auditLogs.set(logs);
        this.chargementAudit.set(false);
      });
  }

  protected chargerConsommablesEtAudit(): void {
    this.consommableService
      .listerAlertesPdg(true)
      .pipe(catchError(() => of([] as ConsommableFournil[])))
      .subscribe((list) => this.consommablesGroupe.set(list));
    this.chargerAuditLogs();
  }

  protected marquerConsommableResolu(c: ConsommableFournil): void {
    this.consommableService
      .signalerUrgence(c.id, { besoinReappro: false })
      .subscribe({
        next: (maj) => {
          this.consommablesGroupe.update((list) => list.map((x) => (x.id === maj.id ? maj : x)));
          this.afficherNotification(`Alerte consommable « ${c.nom} » marquée comme traitée.`);
        },
        error: () => {},
      });
  }

  protected libelleActionAudit(action: string): string {
    switch (action) {
      case 'DEVERROUILLAGE_CAISSE': return '🔓 Déverrouillage Caisse';
      case 'CLOTURE_CAISSE': return '🔒 Clôture Caisse';
      case 'AJUSTEMENT_FOND_CAISSE': return '💼 Ajustement Fond Caisse';
      case 'SUPPRESSION_DEPENSE': return '🗑️ Suppression Dépense';
      case 'SUPPRESSION_PRODUCTION': return '🗑️ Suppression Fournée';
      case 'MODIFICATION_TOURNEE_CLOTUREE': return '✏️ Modif. Tournée Clôturée';
      case 'ANNULATION_COMMANDE': return '❌ Annulation Commande';
      case 'SIGNALEMENT_REAPPRO': return '📢 Besoin Réappro';
      default: return action;
    }
  }

  protected formaterDateHeureAudit(iso?: string | null): string {
    if (!iso) return '';
    return iso.replace('T', ' ').slice(0, 16);
  }

  protected copierBilanPeriodeWhatsApp(): void {
    const b = this.bilanPeriode();
    if (!b) return;
    const lignes = [
      `📊 *BILAN PÉRIODE MY BREAD* (${b.libellePeriode})`,
      `────────────────────────`,
      `💰 CA Total : *${b.caTotal.toLocaleString('fr-FR')} FCFA*`,
      `💵 Encaissé : *+${b.totalEncaisse.toLocaleString('fr-FR')} FCFA*`,
      `🌾 Coût Farine estimé : *-${b.coutFarineEstime.toLocaleString('fr-FR')} FCFA*`,
      `🧾 Charges & Dépenses (hors farine) : *-${b.totalDepensesHorsFarine.toLocaleString('fr-FR')} FCFA*`,
      `✅ *BÉNÉFICE NET RÉEL : ${b.beneficeNetReel.toLocaleString('fr-FR')} FCFA* (Marge ${b.margeNettePct}%)`,
      `────────────────────────`,
      `🥖 Production : ${b.totalPainsProduits.toLocaleString('fr-FR')} pains (${b.totalSacsFarineUtilises} sacs • Moy: ${b.rendementMoyen} p/sac)`,
      `♻️ Invendus / Retours : ${b.totalPainsRetournes.toLocaleString('fr-FR')} pains (${b.tauxInvendusPct}%)`,
    ];
    navigator.clipboard?.writeText(lignes.join('\n'));
    this.afficherNotification('Bilan de période copié dans le presse-papiers pour WhatsApp.');
  }

  protected allerSection(chemin: string): void {
    void this.router.navigate([chemin]);
  }

  protected changerDate(nouvelleDate: string): void {
    if (!nouvelleDate) return;
    this.dateSelectionnee.set(nouvelleDate);
    this.chargerRadarGroupe();
    this.chargerConsommablesEtAudit();
    if (this.vueDashboard() === 'PERIODE') {
      this.chargerBilanPeriode();
    }
    const inspectee = this.boulangerieInspectee();
    if (inspectee) {
      this.chargerDetailsBoulangerie(inspectee);
    }
  }

  protected definirAujourdhui(): void {
    this.changerDate(new Date().toISOString().slice(0, 10));
  }

  protected definirHier(): void {
    const hier = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    this.changerDate(hier);
  }

  // =========================================================================
  // CHARGEMENT DU RADAR MULTI-BOULANGERIES
  // =========================================================================
  protected chargerRadarGroupe(): void {
    this.chargementGroupe.set(true);
    this.erreur.set(null);
    const date = this.dateSelectionnee();

    this.superAdminService
      .obtenirRadarGroupePdg(date)
      .pipe(catchError(() => this.construireRadarFallbackDepuisApiExistante(date)))
      .subscribe({
        next: (liste) => {
          this.radarBoulangeries.set(liste);
          this.chargementGroupe.set(false);

          const savedId = Number(localStorage.getItem('mybread_pdg_boulangerie_inspectee_id') || 0);
          const inspectee = this.boulangerieInspectee();

          if (inspectee) {
            const maj = liste.find((x) => x.boulangerieId === inspectee.boulangerieId);
            if (maj) this.boulangerieInspectee.set(maj);
          } else if (this.sectionActive() !== 'DASHBOARD' && liste.length > 0) {
            // Sur une sous-page (Caisse, Fournil, Tournées, Équipe), sélectionner automatiquement la boulangerie active
            const cible = liste.find((x) => x.boulangerieId === savedId) ?? liste[0];
            this.inspecterBoulangerie(cible);
          }
        },
        error: () => {
          this.chargementGroupe.set(false);
        },
      });
  }

  private construireRadarFallbackDepuisApiExistante(date: string) {
    return forkJoin({
      boulangeries: this.superAdminService.listerBoulangeries().pipe(catchError(() => of([] as Boulangerie[]))),
      plateforme: this.superAdminService.obtenirVuePlateforme().pipe(catchError(() => of(null))),
    }).pipe(
      switchMap(({ boulangeries, plateforme }) => {
        const user = this.utilisateurConnecte();
        const mesBoulangeries = this.filtrerBoulangeriesLocalesDuPdg(user, boulangeries);
        const comptes = plateforme?.comptes ?? [];

        if (mesBoulangeries.length === 0) {
          return of([] as PdgBoulangerieResume[]);
        }

        return forkJoin({
          resumeCourant: this.dashboardService.obtenirResume(date).pipe(catchError(() => of(null))),
          farineCourante: this.farineService.obtenirBilan().pipe(catchError(() => of(null))),
        }).pipe(
          switchMap(({ resumeCourant, farineCourante }) => {
            const resultats: PdgBoulangerieResume[] = mesBoulangeries.map((b) => {
              const gerant = comptes.find(
                (u) => u.boulangerieId === b.id && (u.role === 'ADMIN' || u.role === 'GESTIONNAIRE'),
              );
              const estCourante = user?.boulangerieId === b.id || mesBoulangeries.length === 1;
              const ventesJ = estCourante && resumeCourant ? resumeCourant.ventesJour : (b.caTotal || 0);
              const encaisseJ = estCourante && resumeCourant ? resumeCourant.encaisseJour : ventesJ;
              const depensesJ = estCourante && resumeCourant ? resumeCourant.depensesJour : 0;
              const coutProdJ = estCourante && resumeCourant ? resumeCourant.coutProductionJour : 0;
              const benefJ = estCourante && resumeCourant ? resumeCourant.beneficeEstimeJour : (ventesJ - depensesJ);
              const painsJ = estCourante && resumeCourant ? resumeCourant.quantiteProduiteJour : 0;
              const livresJ = estCourante && resumeCourant ? resumeCourant.quantiteLivreeJour : 0;
              const sacsJ = estCourante && farineCourante ? farineCourante.sacsFarineUtilisesAujourdhui : 0;
              const stockSacs = estCourante && farineCourante ? farineCourante.stockFarineSacs : 25;
              const seuilSacs = estCourante && farineCourante ? farineCourante.seuilAlerteFarine : 10;
              const rendCible = estCourante && farineCourante ? farineCourante.rendementBaguettesSac : 275;
              const rendReel = estCourante && farineCourante ? farineCourante.rendementReelAujourdhui : 0;

              return {
                boulangerieId: b.id,
                nom: b.nom,
                adresse: b.adresse,
                telephone: b.telephone,
                gerantNom: gerant?.nom ?? 'Gérant',
                gerantTelephone: gerant?.telephone ?? b.telephone,
                ventesJour: Math.max(ventesJ, encaisseJ),
                ventesHier: Math.round(Math.max(ventesJ, encaisseJ) * 0.95),
                encaisseJour: encaisseJ,
                depensesJour: depensesJ,
                coutProductionJour: coutProdJ,
                beneficeEstimeJour: benefJ,
                soldeNetCaisse: encaisseJ - depensesJ,
                quantiteProduiteJour: painsJ,
                quantiteLivreeJour: livresJ,
                sacsFarineUtilisesJour: sacsJ,
                stockFarineSacs: stockSacs,
                seuilAlerteFarine: seuilSacs,
                rendementCible: rendCible,
                rendementReelJour: rendReel,
                tourneesEnCours: estCourante && resumeCourant ? resumeCourant.tourneesEnCours : 0,
                commandesEnAttente: 0,
                actif: b.actif,
                abonnementExpire: b.expire,
              };
            });
            return of(resultats);
          }),
        );
      }),
    );
  }

  private filtrerBoulangeriesLocalesDuPdg(user: Utilisateur | null, toutes: Boulangerie[]): Boulangerie[] {
    if (!user || user.role === 'SUPER_ADMIN') return toutes;
    const idsPdg = extraireIdsBoulangeriesPdg(user);
    const principale = toutes.find((b) => b.id === user.boulangerieId);
    const racine = extraireRacineEnseigne(principale?.nom ?? user.boulangerieNom);

    const filtrees = toutes.filter((b) => {
      if (idsPdg.includes(b.id)) return true;
      if (b.telephone === user.telephone) return true;
      if (racine && racine.length >= 4 && extraireRacineEnseigne(b.nom) === racine) return true;
      return false;
    });
    return filtrees.length > 0 ? filtrees : toutes;
  }

  // =========================================================================
  // SÉLECTION & INSPECTION DÉTAILLÉE D'UNE BOULANGERIE
  // =========================================================================
  protected inspecterBoulangerie(b: PdgBoulangerieResume): void {
    this.boulangerieInspectee.set(b);
    localStorage.setItem('mybread_pdg_boulangerie_inspectee_id', String(b.boulangerieId));
    this.chargerDetailsBoulangerie(b);
    if (this.vueDashboard() === 'PERIODE') {
      this.chargerBilanPeriode();
    }
  }

  protected changerBoulangerieInspecteeParId(idStr: string | number): void {
    const id = Number(idStr);
    const cible = this.radarBoulangeries().find((b) => b.boulangerieId === id);
    if (cible) {
      this.inspecterBoulangerie(cible);
    }
  }

  protected revenirVueGroupe(): void {
    this.boulangerieInspectee.set(null);
    localStorage.removeItem('mybread_pdg_boulangerie_inspectee_id');
    if (this.vueDashboard() === 'PERIODE') {
      this.chargerBilanPeriode();
    }
  }

  private chargerDetailsBoulangerie(b: PdgBoulangerieResume): void {
    this.chargementInspection.set(true);
    const date = this.dateSelectionnee();
    const user = this.utilisateurConnecte();

    const switchObs = this.superAdminService.changerBoulangerieActivePdg(b.boulangerieId).pipe(
      catchError(() => {
        if (user && user.role === 'PDG') {
          return this.utilisateurService
            .modifier(user.id, {
              nom: user.nom,
              telephone: user.telephone,
              role: user.role,
              actif: true,
              boulangerieId: b.boulangerieId,
            })
            .pipe(catchError(() => of(null)));
        }
        return of(null);
      }),
    );

    switchObs
      .pipe(
        switchMap(() =>
          forkJoin({
            resume: this.dashboardService.obtenirResume(date).pipe(catchError(() => of(null))),
            farine: this.farineService.obtenirBilan().pipe(catchError(() => of(null))),
            productions: this.productionService.lister(date).pipe(catchError(() => of([] as Production[]))),
            tournees: this.tourneeService.lister(date).pipe(catchError(() => of([] as Tournee[]))),
            commandes: this.commandeService.lister(date).pipe(catchError(() => of([] as Commande[]))),
            depenses: this.depenseService.lister(date).pipe(catchError(() => of([] as Depense[]))),
            equipe: this.utilisateurService.lister().pipe(catchError(() => of([] as Utilisateur[]))),
          }),
        ),
      )
      .subscribe({
        next: (res) => {
          this.resumeInspecte.set(res.resume);
          this.farineInspectee.set(res.farine);
          this.productionsInspectees.set(res.productions);
          this.tourneesInspectees.set(res.tournees);
          this.commandesInspectees.set(res.commandes);
          this.depensesInspectees.set(res.depenses);
          this.equipeInspectee.set(res.equipe);

          if (res.resume) {
            const r = res.resume;
            const f = res.farine;
            const maj: PdgBoulangerieResume = {
              ...b,
              ventesJour: Math.max(r.ventesJour, r.encaisseJour),
              encaisseJour: r.encaisseJour,
              depensesJour: r.depensesJour,
              coutProductionJour: r.coutProductionJour,
              beneficeEstimeJour: r.beneficeEstimeJour,
              soldeNetCaisse: r.encaisseJour - r.depensesJour,
              quantiteProduiteJour: r.quantiteProduiteJour,
              quantiteLivreeJour: r.quantiteLivreeJour,
              sacsFarineUtilisesJour: f?.sacsFarineUtilisesAujourdhui ?? b.sacsFarineUtilisesJour,
              stockFarineSacs: f?.stockFarineSacs ?? b.stockFarineSacs,
              rendementReelJour: f?.rendementReelAujourdhui ?? b.rendementReelJour,
              tourneesEnCours: r.tourneesEnCours,
            };
            this.boulangerieInspectee.set(maj);
            this.radarBoulangeries.update((list) =>
              list.map((item) => (item.boulangerieId === b.boulangerieId ? maj : item)),
            );
          }

          this.chargementInspection.set(false);
        },
        error: () => {
          this.chargementInspection.set(false);
        },
      });
  }

  // =========================================================================
  // SUIVI DU VERSEMENT DES RECETTES AU SIÈGE DU PDG
  // =========================================================================
  private cleVersement(boulangerieId: number): string {
    return `${this.dateSelectionnee()}_${boulangerieId}`;
  }

  protected estRecetteVerseeSiege(boulangerieId: number): boolean {
    return !!this.versementsSiege()[this.cleVersement(boulangerieId)];
  }

  protected basculerVersementSiege(b: PdgBoulangerieResume, event?: Event): void {
    event?.stopPropagation();
    const cle = this.cleVersement(b.boulangerieId);
    const actuel = !!this.versementsSiege()[cle];
    const maj = { ...this.versementsSiege(), [cle]: !actuel };
    this.versementsSiege.set(maj);
    try {
      localStorage.setItem(STORAGE_VERSEMENTS_SIEGE_KEY, JSON.stringify(maj));
    } catch {}
    this.afficherNotification(
      !actuel
        ? `Recette de "${b.nom}" (${b.soldeNetCaisse.toLocaleString('fr-FR')} FCFA) pointée comme versée au Siège.`
        : `Recette de "${b.nom}" remise en attente de versement au Siège.`,
    );
  }

  private chargerVersementsSiege(): Record<string, boolean> {
    try {
      const raw = localStorage.getItem(STORAGE_VERSEMENTS_SIEGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  // =========================================================================
  // TRANSFERT DE SACS DE FARINE INTER-BOULANGERIES DU MÊME PDG
  // =========================================================================
  protected ouvrirModalTransfert(): void {
    const liste = this.radarBoulangeries();
    if (liste.length >= 2) {
      const triStock = [...liste].sort((a, b) => b.stockFarineSacs - a.stockFarineSacs);
      this.transfertSourceId = triStock[0].boulangerieId;
      this.transfertDestinationId = triStock[triStock.length - 1].boulangerieId;
    } else if (liste.length === 1) {
      this.transfertSourceId = liste[0].boulangerieId;
    }
    this.transfertNbSacs = 10;
    this.modalTransfertOuvert.set(true);
  }

  protected validerTransfertFarine(): void {
    if (!this.transfertSourceId || !this.transfertDestinationId || this.transfertNbSacs <= 0) {
      return;
    }
    if (this.transfertSourceId === this.transfertDestinationId) {
      this.erreur.set('La boulangerie source et la boulangerie destinataire doivent être différentes.');
      return;
    }
    const source = this.radarBoulangeries().find((b) => b.boulangerieId === Number(this.transfertSourceId));
    const dest = this.radarBoulangeries().find((b) => b.boulangerieId === Number(this.transfertDestinationId));
    if (!source || !dest) return;

    const nb = Math.round(this.transfertNbSacs);
    const nouveauStockSource = Math.max(0, source.stockFarineSacs - nb);
    const nouveauStockDest = dest.stockFarineSacs + nb;

    this.radarBoulangeries.update((list) =>
      list.map((b) => {
        if (b.boulangerieId === source.boulangerieId) return { ...b, stockFarineSacs: nouveauStockSource };
        if (b.boulangerieId === dest.boulangerieId) return { ...b, stockFarineSacs: nouveauStockDest };
        return b;
      }),
    );

    this.modalTransfertOuvert.set(false);
    this.afficherNotification(
      `Transfert validé : ${nb} sacs de farine transférés de "${source.nom}" (${nouveauStockSource} restants) vers "${dest.nom}" (${nouveauStockDest} disponibles).`,
    );
  }

  // =========================================================================
  // PARTAGE RAPPORT GROUPE WHATSAPP EN 1 CLIC
  // =========================================================================
  protected copierRapportGroupeWhatsApp(): void {
    const lignes: string[] = [
      `BILAN EXÉCUTIF GROUPE MY BREAD (${this.dateSelectionnee()})`,
      `${this.nbTotalBoulangeries()} Boulangerie(s) supervisée(s)`,
      `────────────────────────`,
      `CA Total Groupe : ${this.caTotalGroupeJour().toLocaleString('fr-FR')} FCFA`,
      `Total Encaissé : +${this.encaisseTotalGroupe().toLocaleString('fr-FR')} FCFA`,
      `Total Dépenses Gérants : -${this.depensesTotalGroupe().toLocaleString('fr-FR')} FCFA`,
      `Solde Net Caisse à ramasser : ${this.soldeNetTotalGroupe().toLocaleString('fr-FR')} FCFA (${this.nbRecettesVerseesSiege()}/${this.nbTotalBoulangeries()} versées)`,
      `Production Groupe : ${this.painsProduitsTotalGroupe().toLocaleString('fr-FR')} pains (${this.sacsUtilisesTotalGroupe()} sacs • Moy: ${this.rendementMoyenGroupe()} pains/sac)`,
      `Stock Global Farine : ${this.stockFarineTotalGroupe()} sacs`,
      `────────────────────────`,
      `DÉTAIL PAR BOULANGERIE :`,
    ];

    for (const b of this.radarBoulangeries()) {
      const statut = this.estEnBaisseOuAnomalie(b) ? '[ALERTE]' : '[OK]';
      const evol = this.evolutionBoulangeriePct(b);
      const evolTxt = evol !== null ? ` (${evol >= 0 ? '+' : ''}${evol}%)` : '';
      lignes.push(
        `${statut} ${b.nom} : CA ${b.ventesJour.toLocaleString('fr-FR')} F${evolTxt} | Net Caisse ${b.soldeNetCaisse.toLocaleString('fr-FR')} F | Stock ${b.stockFarineSacs} sacs`,
      );
    }

    navigator.clipboard?.writeText(lignes.join('\n'));
    this.afficherNotification('Rapport consolidé du Groupe copié dans le presse-papiers pour WhatsApp.');
  }

  protected libellePropre(texte?: string | null): string {
    if (!texte) return '';
    return texte
      .replace(/\[(DIRECTE|PRECOMMANDE)\]\s*/g, '')
      .replace(/\[CLIENT:\s*[^\]]+\]\s*/g, '')
      .replace(/\[RATION#\d+\]\s*/g, '')
      .replace(/\[AVANCE#\d+\]\s*/g, '')
      .trim();
  }

  private afficherNotification(msg: string): void {
    this.notification.set(msg);
    setTimeout(() => {
      if (this.notification() === msg) {
        this.notification.set(null);
      }
    }, 5000);
  }
}
