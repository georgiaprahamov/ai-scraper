// tests/newslens.spec.js
const { test, expect } = require('@playwright/test');

// ⚠️ ВАЖНО: Тук сложи адреса, на който ти върви сайта (напр. Live Server)
const LOCAL_URL = 'http://localhost:3000/index.html'; 

test.describe('NewsLens UI Tests', () => {

  // Преди всеки тест, роботът отива на страницата
  test.beforeEach(async ({ page }) => {
    await page.goto(LOCAL_URL);
  });

  test('1. Проверка на заглавието и елементите', async ({ page }) => {
    // Проверяваме дали заглавието на таба е правилно
    await expect(page).toHaveTitle(/AI Резюмиране на статии/);

    // Проверяваме дали полето за линк го има и е празно
    const input = page.locator('#urlInput');
    await expect(input).toBeVisible();
    await expect(input).toBeEmpty();

    // Проверяваме дали бутонът е там
    const button = page.locator('#submitBtn');
    await expect(button).toBeVisible();
    await expect(button).toHaveText(/Анализирай/);
  });

  test('2. Тест за грешка при празен линк', async ({ page }) => {
    // Роботът цъка бутона без да е написал нищо
    await page.locator('#submitBtn').click();

    // Тъй като input-ът има "required" атрибут, браузърът трябва да покаже валидация
    // (Тук проверяваме дали URL полето е фокусирано/невалидно)
    const input = page.locator('#urlInput');
    // Проверка с JavaScript дали полето е невалидно
    const isInvalid = await input.evaluate(el => !el.checkValidity());
    expect(isInvalid).toBe(true);
  });

  test('3. Потребителски поток (Happy Path)', async ({ page }) => {
    // 1. Роботът пише примерен линк
    await page.locator('#urlInput').fill('https://nova.bg/news/view/some-article');

    // 2. Цъка бутона
    await page.locator('#submitBtn').click();

    // 3. Проверяваме дали бутонът показва "loading" състояние (скрива текста, показва спинъра)
    const btnText = page.locator('.btn-text');
    // Ако си направил скрипта да крие текста при зареждане:
    // await expect(btnText).toBeHidden(); 
    
    // БЕЛЕЖКА: Тъй като все още нямаш свързан Backend сървър,
    // тестът ще спре дотук. Когато вържеш Node.js скрипта,
    // ще откоментираш долните редове:
    
    /*
    // 4. Чакаме да се появи резултатът (даваме му 60 секунди, защото AI мисли бавно)
    const resultSection = page.locator('#resultSection');
    await expect(resultSection).toBeVisible({ timeout: 60000 });

    // 5. Проверяваме дали има заглавие в резултата
    const resultTitle = page.locator('#resultTitle');
    await expect(resultTitle).not.toBeEmpty();
    */
  });

});