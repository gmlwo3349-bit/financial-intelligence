export async function openCompanyLookup(page) {
  if (await page.locator('#companyPanel').isHidden()) await page.locator('#companyToggle').click();
}
