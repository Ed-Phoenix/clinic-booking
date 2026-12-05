/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    /** The logged-in staff member, set by the middleware on panel requests. */
    user: { id: number; fullName: string; email: string } | null;
  }
}
