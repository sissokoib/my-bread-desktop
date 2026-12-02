import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';
import { roleGuard } from './guards/role.guard';
import { LayoutComponent } from './layout/layout.component';
import { BulletinsComponent } from './pages/bulletins/bulletins.component';
import { CaisseComponent } from './pages/caisse/caisse.component';
import { CommandesComponent } from './pages/commandes/commandes.component';
import { DashboardComponent } from './pages/dashboard/dashboard.component';
import { EspacePdgComponent } from './pages/espace-pdg/espace-pdg.component';
import { PaiementsComponent } from './pages/paiements/paiements.component';
import { ParametresComponent } from './pages/parametres/parametres.component';
import { ProductionsComponent } from './pages/productions/productions.component';
import { ProfilComponent } from './pages/profil/profil.component';
import { SuperAdminComponent } from './pages/super-admin/super-admin.component';
import { TourneesComponent } from './pages/tournees/tournees.component';
import { LoginComponent } from './public/login/login.component';

export const routes: Routes = [
  // Au démarrage, l'application redirige directement vers le formulaire de connexion
  { path: '', pathMatch: 'full', redirectTo: 'connexion' },
  { path: 'connexion', component: LoginComponent },

  // Espace d'administration protégé par authGuard
  {
    path: '',
    component: LayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: 'tableau-de-bord', component: DashboardComponent },
      { path: 'caisse', component: CaisseComponent },
      { path: 'commandes', component: CommandesComponent },
      { path: 'productions', component: ProductionsComponent },
      { path: 'tournees', component: TourneesComponent },
      { path: 'bulletins', component: BulletinsComponent },
      { path: 'paiements', component: PaiementsComponent },
      {
        path: 'depenses',
        redirectTo: () =>
          inject(Router).createUrlTree(['/caisse'], { queryParams: { onglet: 'depenses' } }),
      },
      { path: 'parametres', component: ParametresComponent },
      {
        path: 'produits',
        redirectTo: () =>
          inject(Router).createUrlTree(['/parametres'], { queryParams: { tab: 'produits' } }),
      },
      {
        path: 'zones',
        redirectTo: () =>
          inject(Router).createUrlTree(['/parametres'], { queryParams: { tab: 'zones' } }),
      },
      {
        path: 'utilisateurs',
        canActivate: [roleGuard('SUPER_ADMIN', 'ADMIN')],
        redirectTo: () =>
          inject(Router).createUrlTree(['/parametres'], { queryParams: { tab: 'equipes' } }),
      },
      { path: 'clients', redirectTo: 'commandes' },
      { path: 'profil', component: ProfilComponent },
      {
        path: 'espace-pdg',
        component: EspacePdgComponent,
        data: { section: 'DASHBOARD' },
        canActivate: [roleGuard('PDG', 'SUPER_ADMIN', 'ADMIN')],
      },
      {
        path: 'espace-pdg/caisse',
        component: EspacePdgComponent,
        data: { section: 'CAISSE' },
        canActivate: [roleGuard('PDG', 'SUPER_ADMIN', 'ADMIN')],
      },
      {
        path: 'espace-pdg/fournil',
        component: EspacePdgComponent,
        data: { section: 'FOURNIL' },
        canActivate: [roleGuard('PDG', 'SUPER_ADMIN', 'ADMIN')],
      },
      {
        path: 'espace-pdg/tournees',
        component: EspacePdgComponent,
        data: { section: 'TOURNEES' },
        canActivate: [roleGuard('PDG', 'SUPER_ADMIN', 'ADMIN')],
      },
      {
        path: 'espace-pdg/equipe',
        component: EspacePdgComponent,
        data: { section: 'EQUIPE' },
        canActivate: [roleGuard('PDG', 'SUPER_ADMIN', 'ADMIN')],
      },
      {
        path: 'super-admin',
        component: SuperAdminComponent,
        canActivate: [roleGuard('SUPER_ADMIN', 'PDG', 'ADMIN')],
      },
    ],
  },

  // Redirection par défaut pour toute URL inconnue
  { path: '**', redirectTo: 'connexion' },
];
