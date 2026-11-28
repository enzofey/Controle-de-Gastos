# App de gastos (Delphi 12 + Supabase)

## Pastas
- `01_tabelas.sql`: tabelas do banco (já rodado no Supabase)
- `config.json`: URL e chave publishable (a chave é pública por desenho)
- `app\`: projeto Delphi

## Abrir no Delphi (Windows)
1. File > Open Project > `app\GastosApp.dpr`. O Delphi cria o `.dproj` sozinho.
2. Se pedir, aceite criar o projeto.
3. Escolha o alvo **Windows 64-bit** e rode (F9).
4. Faça login com o usuário criado no Supabase.
5. Digite `30 mercado` e envie. Veja a linha aparecer em Table Editor > gastos.

## Teste da fila offline
1. Desligue a internet do PC.
2. Digite alguns gastos. Ficam com ⏳.
3. Ligue a internet. Em segundos ficam com ✓.

## iPhone (precisa do Mac)
1. No Project Manager, clique direito em GastosApp > Add Platform > iOS Device 64-bit.
2. Configure o Mac em Tools > Options > Connection Profile Manager.
3. Rode no iPhone.
