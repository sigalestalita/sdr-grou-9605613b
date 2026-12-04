/* Gerado a partir do Playbook CS v4 (Sales Coach). Não editar à mão: o texto vem do arquivo do playbook. */
import type { ModeloDeContato } from "./modelos-de-contato";

export const MODELOS_V4: ModeloDeContato[] = [
  {
    id: "boas_vindas",
    grupo: "onboarding",
    titulo: "Boas-vindas",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Oi, [nome do cliente], tudo bem?\n\nEstamos felizes em iniciar essa jornada com você e tenho certeza que vamos construir uma parceria de sucesso!\n\nEu sou a [nome CS] e vou acompanhar você em todo caminho de utilização das nossas soluções.\n\nComo próximos passos, temos o seguinte cronograma:\n\n*Reunião de Onboarding e Treinamento da Plataforma PDA*\n\nO objetivo dessa reunião é nos conhecermos e alinhar as expectativas. Além disso, vou fazer a apresentação do nosso produto, suas funcionalidades e como você as usa no dia a dia.\n\nO canal fica aberto comigo para dúvidas e encaminho também o manual do treinamento técnico nesse link: [link Manual Técnico]\n\nQuando você tem disponibilidade para marcarmos nossa reunião de onboarding?\n(ENVIAR SELO + MATERIAIS NO DRIVE)",
  },
  {
    id: "verificacao_login",
    grupo: "onboarding",
    titulo: "Verificação de login",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome do Cliente]!\n\nGostaria de confirmar se já está tudo certo com o seu login na nossa plataforma. Você conseguiu acessar sem problemas?\n\nAlém disso, estou enviando um card com o passo a passo para a criação de novos usuários na plataforma, caso precise adicionar mais pessoas à sua conta.\n\nSe tiver qualquer dúvida ou precisar de ajuda adicional, estou à disposição!",
  },
  {
    id: "pos_certificacao",
    grupo: "onboarding",
    titulo: "Pós-certificação (EADs)",
    canal: "email",
    assunto: "Pós-certificação (EADs)",
    texto:
      "Olá, [Nome do Cliente]!\n\nParabéns por concluir sua Certificação PDA! Agora que você atingiu esse importante marco, queremos convidar você para dar o próximo passo na sua jornada de aprendizado.\n\nTemos cursos exclusivos que irão potencializar ainda mais o seu conhecimento:\n\n- EAD Devolutiva de Alto Impacto\n- EAD Como Recrutar e Contratar Através da Análise Comportamental\n- EAD Como Desenvolver Pessoas Analisando Perfis Comportamentais\n\nPara se inscrever, basta entrar em contato conosco pelo WhatsApp: [Link WhatsApp].",
  },
  {
    id: "convite_mc_cargos",
    grupo: "masterclass",
    titulo: "Convite: Masterclass Construção de Cargos",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Gostaria de convidar você para uma Masterclass exclusiva sobre Construção de Cargos na plataforma PDA. Vamos mostrar como usar a construção de cargos de forma mais assertiva e rápida tanto para recrutamento, mapeamento e desenvolvimento.\n\nPara agendar, clique aqui: [Link da Agenda]",
  },
  {
    id: "convite_mc_relatorios",
    grupo: "masterclass",
    titulo: "Convite: Masterclass Relatórios PDA",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Tudo bem por aí? Gostaríamos de convidar você para uma Masterclass exclusiva sobre Relatórios no PDA! Você vai aprender a usar os relatórios de forma prática e estratégica para tomar decisões mais assertivas.\n\nA masterclass é 100% gratuita e sem impacto no consumo de créditos: [LINK AGENDA]",
  },
  {
    id: "convite_mc_pdi",
    grupo: "masterclass",
    titulo: "Convite: Masterclass PDI",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Gostaria de convidar você para o nosso Masterclass de PDI! Você aprenderá a montar um PDI personalizado baseado nos eixos comportamentais do PDA — planos de desenvolvimento mais precisos e estratégicos.\n\nClique para agendar: [Link da Agenda]",
  },
  {
    id: "convite_mc_360",
    grupo: "masterclass",
    titulo: "Convite: Masterclass Feedback 360",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Gostaria de convidar você para o nosso Masterclass de Feedback 360! Você aprenderá a avaliar líderes com uma visão completa — superiores, colegas e liderados — de forma muito mais eficaz.\n\nClique para agendar: [Link da Agenda]",
  },
  {
    id: "convite_mc_tov",
    grupo: "masterclass",
    titulo: "Convite: Masterclass TOV",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Gostaria de convidar você para o nosso Masterclass de TOV! Você aprenderá como aplicar orientação vocacional baseada nas inteligências múltiplas — ótimo para jovens aprendizes e transição de carreira.\n\nClique para agendar: [Link da Agenda]",
  },
  {
    id: "pos_mc_cargos_material",
    grupo: "pos_masterclass",
    titulo: "Pós-masterclass Cargos: material",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Conforme combinamos, estou enviando os materiais do Masterclass de Construção de Cargos, que vai ajudar você a usar a ferramenta para recrutamento, seleção e desenvolvimento de forma mais assertiva e estratégica.\n\nMaterial: [Link para o material]\n\nGostaríamos de saber como tem sido sua experiência. Sua opinião é muito importante! [Link CSAT]",
  },
  {
    id: "pos_mc_cargos_verificacao",
    grupo: "pos_masterclass",
    titulo: "Pós-masterclass Cargos: verificação (7–14 dias)",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Gostaria de saber se você já criou algum cargo na nossa plataforma. Está conseguindo utilizar a funcionalidade com facilidade? Caso precise de orientação, estou à disposição.\n\n[Link para a agenda]",
  },
  {
    id: "pos_mc_pdi_material",
    grupo: "pos_masterclass",
    titulo: "Pós-masterclass PDI: material",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Conforme combinado, estou enviando os materiais do Masterclass de PDI. Tenho certeza de que essas informações serão valiosas para seus projetos de desenvolvimento!\n\nMaterial: [Link para o material] | CSAT: [Link]",
  },
  {
    id: "pos_mc_pdi_verificacao",
    grupo: "pos_masterclass",
    titulo: "Pós-masterclass PDI: verificação",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Gostaria de saber como está sendo a utilização do modelo de PDI. Você está conseguindo aplicar o modelo de forma eficaz? [Link para a agenda]",
  },
  {
    id: "pos_mc_relatorios_material",
    grupo: "pos_masterclass",
    titulo: "Pós-masterclass Relatórios: material",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Conforme combinado, estou enviando os materiais do Masterclass de Relatórios. Tenho certeza de que será muito útil para aprimorar sua utilização dos relatórios na plataforma!\n\nMaterial: [Link] | CSAT: [Link]",
  },
  {
    id: "pos_mc_relatorios_verificacao",
    grupo: "pos_masterclass",
    titulo: "Pós-masterclass Relatórios: verificação",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Gostaria de saber se você conseguiu acessar todos os relatórios PDA e se conseguiu utilizá-los de forma estratégica. Existe algum relatório que você gostaria de explorar mais a fundo?\n\n[Link para a agenda]",
  },
  {
    id: "pos_mc_360_material",
    grupo: "pos_masterclass",
    titulo: "Pós-masterclass Feedback 360: material",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Conforme combinado, estou enviando os materiais do Masterclass de Feedback 360. Fique à vontade para me chamar se tiver dúvidas!\n\nMaterial: [Link] | CSAT: [Link]",
  },
  {
    id: "pos_mc_360_verificacao",
    grupo: "pos_masterclass",
    titulo: "Pós-masterclass Feedback 360: verificação",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Gostaria de saber como está sendo a utilização do Feedback 360 em sua empresa. Vocês já começaram a aplicar com as lideranças? [Link para a agenda]",
  },
  {
    id: "pos_mc_tov_material",
    grupo: "pos_masterclass",
    titulo: "Pós-masterclass TOV: material",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Conforme combinado, estou enviando os materiais do Masterclass de TOV. Tenho certeza que será um material valioso para projetos com jovens em busca de orientação de carreira.\n\nMaterial: [Link] | CSAT: [Link]",
  },
  {
    id: "pos_mc_tov_verificacao",
    grupo: "pos_masterclass",
    titulo: "Pós-masterclass TOV: verificação",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Gostaria de saber se você já teve a oportunidade de utilizar o TOV em algum processo. Está conseguindo aplicar da forma que imaginou? [Link para a agenda]",
  },
  {
    id: "biblioteca_cs",
    grupo: "plataforma",
    titulo: "Apresentação da Biblioteca CS",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Temos o prazer de anunciar a nossa *Biblioteca da área de Sucesso do Cliente*, um recurso exclusivo com uma ampla gama de opções e informações sobre o PDA Assessment. Você encontrará o Manual de Treinamento, PDF de Competências, modelos de relatórios e materiais complementares.\n\nA Biblioteca está disponível aqui: [Link para a Biblioteca]\n\nAlém disso, temos Cursos EAD disponíveis com cupom de desconto exclusivo!",
  },
  {
    id: "retencao_pesquisa",
    grupo: "retencao",
    titulo: "Pesquisa diagnóstica (4 motivos)",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome], esperamos que você esteja bem! Notamos que faz algum tempo desde o nosso último contato. Gostaríamos de saber se há algo que possamos fazer para continuar agregando valor.\n\nAlgum dos seguintes motivos está impactando o seu uso?\n\n1. Não tenho Certificação PDA.\n2. A pessoa responsável na empresa saiu.\n3. O PDA não solucionou nosso problema.\n4. A plataforma está difícil de usar.",
  },
  {
    id: "retencao_op1",
    grupo: "retencao",
    titulo: "Resposta 1: sem certificação",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos muito pela sua resposta! Gostaríamos de oferecer uma Cortesia Especial para a nossa Certificação PDA! Clique no link abaixo para agendar: [Link para a agenda]",
  },
  {
    id: "retencao_op2",
    grupo: "retencao",
    titulo: "Resposta 2: responsável saiu",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos pela sua resposta! Como a pessoa responsável saiu, gostaríamos de convidar você para um Treinamento Técnico da Plataforma PDA. Clique abaixo para agendar: [Link para a agenda]",
  },
  {
    id: "retencao_op3",
    grupo: "retencao",
    titulo: "Resposta 3: PDA não resolveu",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos pela sua resposta! Temos uma Masterclass Exclusiva sobre Relatórios PDA, onde mostramos como o PDA resolve os principais desafios do RH. Vamos agendar um bate-papo rápido? [Link para a agenda]",
  },
  {
    id: "retencao_op4",
    grupo: "retencao",
    titulo: "Resposta 4: dificuldade de uso",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos pela sua resposta! Gostaríamos de convidar você para um Treinamento Técnico personalizado para resolver qualquer dificuldade. Clique para agendar: [Link para a agenda]",
  },
  {
    id: "retencao_incentivo",
    grupo: "retencao",
    titulo: "Incentivo (15 dias no funil de inativação)",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Temos o prazer de anunciar a inauguração da nossa nova *Biblioteca da área de Sucesso do Cliente (CS)*, um recurso exclusivo com uma ampla gama de opções e informações sobre o PDA Assessment.\n\nVocê encontrará: Manual de Treinamento Técnico, PDF com descritivo das Competências, Modelos de relatórios e Materiais complementares.\n\nA Biblioteca está disponível aqui: [Link para a Biblioteca]\n\nAlém disso, temos Cursos EAD disponíveis para você com cupom de desconto exclusivo!",
  },
  {
    id: "retencao_linkedin",
    grupo: "retencao",
    titulo: "LinkedIn (vermelho crítico)",
    canal: "linkedin",
    assunto: null,
    texto:
      "Olá, [Nome], sou [Seu Nome], da Grou. Gostaria de oferecer uma cortesia exclusiva com acesso a nossos Cursos EAD e Certificação PDA. Podemos agendar um bate-papo rápido e liberar o voucher cortesia?\n\nAguardo seu retorno!",
  },
  {
    id: "retencao_breakup",
    grupo: "retencao",
    titulo: "Break-up (encerramento de tentativas)",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome], tudo bem com você? Estamos entrando em contato pela última vez, pois não recebemos retorno das nossas últimas mensagens. De qualquer forma, queremos reforçar que estamos à disposição para apoiar você para que obtenha os melhores resultados através da plataforma PDA. Caso precise de algo no futuro, conte conosco. Tenha um ótimo dia!",
  },
  {
    id: "rent_pesquisa",
    grupo: "rentabilizacao",
    titulo: "Pesquisa de direcionamento",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Esperamos que você esteja bem! Gostaríamos de saber em qual área podemos agregar ainda mais valor com a utilização do PDA?\n\n1. Recrutamento\n2. Desenvolvimento",
  },
  {
    id: "rent_rec_implementacao",
    grupo: "rentabilizacao",
    titulo: "Recrutamento: implementação na seleção",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos por responder à nossa pesquisa! Gostaríamos de convidar você para o nosso Curso EAD de Recrutamento e Seleção, com conteúdos exclusivos sobre o tema. Além disso, queremos apresentar todas as soluções para tornar seus processos de Atração e Seleção ainda mais estratégicos. *Agende um horário:* [Link da Agenda]",
  },
  {
    id: "rent_rec_conceitos",
    grupo: "rentabilizacao",
    titulo: "Recrutamento: consolidar conceitos",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos por responder! Convidamos você para o *Masterclass de Refresh PDA* — uma oportunidade para consolidar os conceitos aplicados ao recrutamento. *Agende:* [Link da Agenda]",
  },
  {
    id: "rent_rec_cargos",
    grupo: "rentabilizacao",
    titulo: "Recrutamento: Construção de Cargos",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos por responder! Convidamos você para o *Masterclass de Construção de Cargos* — para aumentar a eficácia dos processos seletivos e mapeamento de talentos. *Agende:* [Link da Agenda]",
  },
  {
    id: "rent_rec_relatorios",
    grupo: "rentabilizacao",
    titulo: "Recrutamento: relatórios",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos por responder! Convidamos você para o *Masterclass de Relatórios PDA*, focando nos relatórios ideais para processos de recrutamento e seleção. *Agende:* [Link da Agenda]",
  },
  {
    id: "rent_dev_implementacao",
    grupo: "rentabilizacao",
    titulo: "Desenvolvimento: implementação",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos por responder! Convidamos você para o *Masterclass de PDI* — melhores práticas para criar e aplicar planos de desenvolvimento eficazes. *Agende:* [Link da Agenda]",
  },
  {
    id: "rent_dev_conceitos",
    grupo: "rentabilizacao",
    titulo: "Desenvolvimento: consolidar conceitos",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos por responder! Convidamos você para o *Masterclass de Refresh PDA*, com foco nas melhores práticas para projetos de desenvolvimento. *Agende:* [Link da Agenda]",
  },
  {
    id: "rent_dev_pdi",
    grupo: "rentabilizacao",
    titulo: "Desenvolvimento: PDI com PDA",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos por responder! Convidamos você para o *Masterclass de PDI* — planos de desenvolvimento individuais mais precisos e estratégicos. *Agende:* [Link da Agenda]",
  },
  {
    id: "rent_dev_relatorios",
    grupo: "rentabilizacao",
    titulo: "Desenvolvimento: relatórios",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Agradecemos por responder! Convidamos você para o *Masterclass de Relatórios PDA* com foco em relatórios para projetos de desenvolvimento. *Agende:* [Link da Agenda]",
  },
  {
    id: "case_gerdau",
    grupo: "cases",
    titulo: "Case Gerdau — Seleção Segura",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Gostaríamos de compartilhar um *case de sucesso sobre Construção de Cargos e Aplicação da Análise Comportamental* para um *Processo de Seleção Segura* com objetivo de *Reduzir Riscos Operacionais*. Neste case, mostramos como uma grande empresa do setor industrial trouxe mais segurança e previsibilidade para a operação.\n\n[Link do Case] | *Agende um horário:* [Link da Agenda]",
  },
  {
    id: "case_suzano",
    grupo: "cases",
    titulo: "Case Suzano — Redução de Riscos",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Gostaríamos de compartilhar um *case de sucesso sobre Redução de Riscos em acidentes com Análise Comportamental*. Uma empresa de logística e transporte usou a análise comportamental para estruturar seleção de motoristas, reduzindo riscos e aumentando a segurança.\n\n[Link do Case] | *Agende um horário:* [Link da Agenda]",
  },
  {
    id: "case_origo",
    grupo: "cases",
    titulo: "Case Origo — Time Comercial",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Gostaríamos de compartilhar um *case sobre Mapeamento do time Comercial* para *contratações mais assertivas*. Uma empresa de energia solar identificou o perfil dos melhores vendedores e usou como referência para futuras contratações.\n\n[Link do Case] | *Agende um horário:* [Link da Agenda]",
  },
  {
    id: "material_nr1",
    grupo: "cases",
    titulo: "Material NR-1 — Segurança Psicossocial",
    canal: "whatsapp",
    assunto: null,
    texto:
      "A *NR-1* exige que as empresas gerenciem também *riscos psicossociais* (estresse, sobrecarga). O PDA conecta-se diretamente a essa exigência. Gostaríamos de apresentar como a análise comportamental pode proteger sua empresa e seus colaboradores.\n\n[Link do Material] | *Agende um horário:* [Link da Agenda]",
  },
  {
    id: "cruzada_tendencias",
    grupo: "jornada_cruzada",
    titulo: "E-mail: Tendências Grupais",
    canal: "email",
    assunto: "Tendências Grupais",
    texto:
      "Olá, [Nome do Cliente]! Estou entrando em contato para convidar você a conhecer o relatório de Tendências Grupais disponível na plataforma PDA.\n\nCom esse relatório, você poderá:\n- Identificar padrões comportamentais do time\n- Facilitar comunicação e colaboração\n- Aprimorar a dinâmica de equipe\n- Planejar intervenções estratégicas baseadas em dados\n\nPosso agendar uma demonstração? [Link para agendar]",
  },
  {
    id: "cruzada_lider",
    grupo: "jornada_cruzada",
    titulo: "E-mail: Líder x Liderado",
    canal: "email",
    assunto: "Líder x Liderado",
    texto:
      "Olá, [Nome do Cliente]! Estou convidando você a conhecer o relatório de Compatibilidade Líder e Liderado na plataforma PDA — sem custo adicional e de uso ilimitado.\n\nCom esse relatório, você poderá:\n- Alinhar estilos de liderança com o perfil dos liderados\n- Identificar onde líderes e liderados se complementam\n- Embasar mentoria de líderes com dados comportamentais\n\nPosso agendar uma demonstração? [Link para agendar]",
  },
  {
    id: "cruzada_competencias",
    grupo: "jornada_cruzada",
    titulo: "E-mail: Compatibilidade com Competências",
    canal: "email",
    assunto: "Compatibilidade com Competências",
    texto:
      "Olá, [Nome do Cliente]! Você pode compatibilizar as competências diretamente na sua base na Plataforma PDA — sem custo adicional, de uso ilimitado.\n\nEsse recurso permite:\n- Identificar potenciais individuais\n- Formar equipes eficazes por complementaridade\n- Orientar planos de desenvolvimento individuais\n- Embasar decisões de promoção e realocação\n\nEntre em contato para explorar: [Link para agendar]",
  },
  {
    id: "cruzada_combinado",
    grupo: "jornada_cruzada",
    titulo: "E-mail: Líder x Liderado + Tendências",
    canal: "email",
    assunto: "Líder x Liderado + Tendências",
    texto:
      "Olá, [Nome do Cliente]! Gostaria de compartilhar funcionalidades avançadas que podem agregar valor aos seus projetos: os Relatórios Líder x Liderado e Tendências Grupais. Os dois não têm custo adicional e são de uso ilimitado.\n\nLíder x Liderado: alinha estilos de liderança com necessidades dos liderados, identifica complementaridades e embasa mentoria de líderes.\n\nTendências Grupais: analisa padrões do grupo, facilita comunicação, planeja intervenções baseadas em dados comportamentais — e ajuda a identificar quais perfis recrutar para complementar o time.\n\nPosso agendar uma demonstração das duas ferramentas? [Link para agendar]",
  },
  {
    id: "reativacao_novidades",
    grupo: "reativacao",
    titulo: "E-mail: Novidades da Plataforma",
    canal: "email",
    assunto: "Novidades Plataforma PDA",
    texto:
      "Olá, [Nome]! Como você está?\n\nSentimos a sua falta e viemos convidar você para uma agenda de apresentação das atualizações da Plataforma PDA.\n\nEntre várias novas funcionalidades, estão os Relatórios Dinâmicos — uma experiência diferenciada na leitura e análise de dados com múltiplos cruzamentos.\n\nAgende conosco para demonstrarmos todas essas possibilidades: [Link de Agenda]",
  },
  {
    id: "reativacao_whatsapp",
    grupo: "reativacao",
    titulo: "WhatsApp de reativação",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome]! Percebemos que faz um tempo que você não acessa a plataforma PDA. Gostaríamos de te convidar a explorar nossos novos produtos, como o *Feedback 360* e os *Relatórios Dinâmicos*, que podem agregar muito valor à sua experiência.\n\nAlém disso, temos *5 masterclasses gratuitos* para potencializar ainda mais o seu uso: Construção de Cargos, Refresh PDA, PDI, Feedback 360 e Devolutiva em Grupo.\n\nQual o melhor dia e horário para conversar sobre essas novidades?",
  },
  {
    id: "reativacao_fup1",
    grupo: "reativacao",
    titulo: "Follow-up 1 (após 2 e-mails)",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome], tudo bem? Nas últimas semanas enviamos dois e-mails sobre os nossos Masterclasses e sobre o Feedback 360 na plataforma PDA. Gostaríamos de saber se você deseja marcar uma agenda para alinharmos o Masterclass que mais vai agregar valor ao seu projeto atual. Se houver dúvida sobre o Feedback 360, também estamos à disposição!",
  },
  {
    id: "reativacao_fup2",
    grupo: "reativacao",
    titulo: "Follow-up 2",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome], espero que esteja bem. Estamos verificando se você teve a oportunidade de revisar os últimos e-mails sobre os relatórios sem custo disponíveis de forma ilimitada na plataforma PDA. Caso tenha alguma dúvida sobre a aplicabilidade, estou aqui para ajudar.",
  },
  {
    id: "reativacao_breakup",
    grupo: "reativacao",
    titulo: "Break-up final",
    canal: "whatsapp",
    assunto: null,
    texto:
      "Olá, [Nome], tudo bem? Estamos entrando em contato pela última vez, pois não recebemos retorno das nossas últimas mensagens. De qualquer forma, queremos reforçar que estamos à disposição para apoiar você para que obtenha os melhores resultados através da plataforma PDA. Caso precise de algo no futuro, conte conosco.",
  },
];
