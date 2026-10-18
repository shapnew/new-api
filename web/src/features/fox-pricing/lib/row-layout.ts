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
/**
 * Model-square list columns (md and up): name, tags and endpoints, price,
 * health, actions. The list owns the columns and every row is a subgrid, so
 * rows with and without "Try it" line up; the action column is as wide as
 * its widest row in any language.
 */
export const MODEL_LIST_GRID =
  'md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.05fr)_minmax(0,1.35fr)_minmax(0,1.3fr)_auto]'

export const MODEL_ROW_SUBGRID = 'md:col-span-full md:grid-cols-subgrid'
