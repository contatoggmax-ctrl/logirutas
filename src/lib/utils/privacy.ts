export function maskCustomerName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Cliente';
  if (parts.length === 1) return parts[0];
  const firstName = parts[0];
  const lastInitial = parts[parts.length - 1][0]?.toUpperCase() || '';
  return `${firstName} ${lastInitial}.`;
}

export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 1) return '•••@•••';
  const user = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const visible = user.slice(0, Math.min(2, user.length));
  return `${visible}•••@${domain}`;
}

export function maskStreetAddress(addressLine1: string): string {
  const trimmed = addressLine1.trim();
  if (!trimmed) return 'Domicilio verificado';
  // Replace numbers (house/apartment numbers) with ••• for privacy while preserving street name
  const maskedNumbers = trimmed.replace(/\d+/g, '•••');
  if (maskedNumbers !== trimmed) {
    return maskedNumbers;
  }
  if (trimmed.length <= 8) return `${trimmed.slice(0, 3)}•••`;
  return `${trimmed.slice(0, Math.ceil(trimmed.length * 0.65))} •••`;
}

export function renderCustomerMessageEs(
  template: string,
  vars: {
    nombre: string;
    producto: string;
    codigo: string;
    link: string;
    plazo: string;
    marca: string;
  }
): string {
  return template
    .replace(/\{nombre\}/gi, vars.nombre)
    .replace(/\{producto\}/gi, vars.producto)
    .replace(/\{codigo\}/gi, vars.codigo)
    .replace(/\{link\}/gi, vars.link)
    .replace(/\{plazo\}/gi, vars.plazo)
    .replace(/\{marca\}/gi, vars.marca);
}
