import { ActivatedRoute, Router } from '@angular/router';

/**
 * True when the page was opened with ?create=1 (a Home quick action). The flag is then removed from the address, so
 * going back or reloading does not open the form again.
 */
export function takeCreateFlag(route: ActivatedRoute, router: Router): boolean {
  if (route.snapshot.queryParamMap.get('create') !== '1') return false;
  void router.navigate([], { relativeTo: route, queryParams: { create: null }, queryParamsHandling: 'merge', replaceUrl: true });
  return true;
}
