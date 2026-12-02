import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { API_URL } from '../services/api.config';
import { AuthService } from '../services/auth.service';

/** Ajoute le jeton JWT aux appels API et déconnecte l'utilisateur si la session ou l'abonnement expire. */
export const authInterceptor: HttpInterceptorFn = (requete, suivant) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.token();
  const appelApi = requete.url.startsWith(API_URL);

  const activePdgBId =
    typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem('mybread_pdg_boulangerie_inspectee_id')
      : null;

  const headers: Record<string, string> = {};
  if (token && appelApi) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (
    appelApi &&
    activePdgBId &&
    !requete.headers.has('X-Boulangerie-Id') &&
    auth.aRole('PDG', 'SUPER_ADMIN')
  ) {
    headers['X-Boulangerie-Id'] = activePdgBId;
  }

  const requeteAuthentifiee =
    Object.keys(headers).length > 0 ? requete.clone({ setHeaders: headers }) : requete;

  return suivant(requeteAuthentifiee).pipe(
    catchError((erreur: HttpErrorResponse) => {
      if (appelApi && !requete.url.endsWith('/auth/login')) {
        // Ne JAMAIS déconnecter brutalement si l'erreur concerne une opération d'administration, de prolongation, le module farine, l'espace PDG ou le back-office super-admin
        if (
          requete.url.includes('/super-admin') ||
          requete.url.includes('/prolonger') ||
          requete.url.includes('/farine') ||
          router.url.includes('super-admin') ||
          router.url.includes('espace-pdg')
        ) {
          console.warn('Erreur sur requête spécifique (session préservée) :', requete.url, erreur.status);
          return throwError(() => erreur);
        }

        const msg = erreur.error?.message;
        // Si l'abonnement est arrivé à échéance (403 Forbidden ou message d'échéance)
        if (
          (erreur.status === 403 || erreur.status === 401) &&
          msg &&
          (msg.toLowerCase().includes('abonnement') || msg.toLowerCase().includes('échéance'))
        ) {
          auth.logout(false);
          void router.navigate(['/connexion'], {
            queryParams: { erreur: msg },
          });
        } else if (erreur.status === 401) {
          console.warn('Session expirée ou non autorisée (401) sur:', requete.url);
          auth.logout(false);
          void router.navigate(['/connexion'], {
            queryParams: { erreur: 'Votre session a expiré ou est invalide. Veuillez vous reconnecter.' },
          });
        }
      }
      return throwError(() => erreur);
    }),
  );
};

