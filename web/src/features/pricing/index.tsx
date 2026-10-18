/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { AuthenticatedLayout, PublicLayout } from '@/components/layout'
import { FoxPricingPage } from '@/features/fox-pricing'
import { useAuthStore } from '@/stores/auth-store'

/**
 * Model square at /pricing. FoxAPI: signed-in users get it inside the
 * console shell (the sidebar stays put); guests keep the public layout.
 */
export function Pricing() {
  const signedIn = useAuthStore((state) => Boolean(state.auth.user))

  if (signedIn) {
    return (
      <AuthenticatedLayout>
        <FoxPricingPage shell='console' />
      </AuthenticatedLayout>
    )
  }

  return (
    <PublicLayout showMainContainer={false}>
      <FoxPricingPage shell='public' />
    </PublicLayout>
  )
}
