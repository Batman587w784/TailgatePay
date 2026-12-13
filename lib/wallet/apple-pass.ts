// lib/wallet/apple-pass.ts
// Apple Wallet (.pkpass) generation for event tickets.
// Requires Apple Developer certificates (set via env, base64-encoded). The route
// guards on APPLE_PASS_CERT_B64 and only calls this once certs are configured.
// Casts to `any` keep this version-agnostic against passkit-generator's typings.

import { PKPass } from 'passkit-generator'

export interface TicketPassInput {
  ticketNumber: string
  eventName: string
  eventDate: string
  eventLocation: string
  holderName: string
  orgName: string
  qrData: string
}

export async function generateTicketPass(input: TicketPassInput) {
  const { ticketNumber, eventName, eventDate, eventLocation, holderName, orgName, qrData } = input

  const certificates = {
    signerCert: Buffer.from(process.env.APPLE_PASS_CERT_B64 || '', 'base64'),
    signerKey: Buffer.from(process.env.APPLE_PASS_KEY_B64 || '', 'base64'),
    signerKeyPassphrase: process.env.APPLE_PASS_KEY_PASSPHRASE,
    wwdr: Buffer.from(process.env.APPLE_WWDR_CERT_B64 || '', 'base64'),
  }

  const pass = new PKPass({}, certificates as any, {
    description: eventName,
    organizationName: orgName,
    passTypeIdentifier: process.env.APPLE_PASS_TYPE_ID || 'pass.com.tailgatepay.ticket',
    serialNumber: ticketNumber,
    teamIdentifier: process.env.APPLE_TEAM_ID || '',
    backgroundColor: 'rgb(13, 31, 110)',
    foregroundColor: 'rgb(255, 255, 255)',
  } as any)

  ;(pass as any).type = 'eventTicket'

  pass.headerFields.push({ key: 'event', label: 'EVENT', value: eventName })
  pass.primaryFields.push({ key: 'holder', label: 'NAME', value: holderName })
  pass.secondaryFields.push(
    { key: 'date', label: 'DATE', value: eventDate },
    { key: 'location', label: 'LOCATION', value: eventLocation }
  )
  pass.auxiliaryFields.push({ key: 'ticket', label: 'TICKET', value: ticketNumber })

  pass.setBarcodes({ message: qrData, format: 'PKBarcodeFormatQR' })

  return pass
}
