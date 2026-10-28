/**
 * A portfolio as the accounting pickers offer it.
 *
 * Its own module rather than a panel's, because both the panels and the
 * capture form need it, and the panels render the form — a type shared out of
 * either one would make the two import each other.
 */
export interface PortfolioOption {
  id: string;
  name: string;
  clientId: string;
  clientName: string;
}
