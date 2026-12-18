import 'server-only';

/**
 * Token de acesso da API de Conversões da Meta (Gerenciador de Eventos →
 * pixel → Configurações → "Gerar token de acesso").
 *
 * ⚠️ É uma credencial: NÃO preencha enquanto o repositório for público no
 * GitHub — qualquer pessoa poderia enviar eventos falsos ao pixel. Vazio, o
 * envio pelo servidor fica desligado e o evento "Lead" segue só pelo navegador.
 *
 * `server-only` garante que este arquivo nunca entra no JavaScript do navegador.
 */
export const META_CAPI_ACCESS_TOKEN = '';
